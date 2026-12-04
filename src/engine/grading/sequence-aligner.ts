import type { GradingMode } from '../../schemas/grading-rule.schema';
import { DataNotFoundError, getChecklist, getSkillById } from '../../repositories/database-repository';
import type { ChecklistItem } from '../../types';
import { DEFAULT_GRADING_MODE, gradeWithRule, ruleHasContent } from './checklist-grader';
import { conditionValue, type GradingContext } from './conditional-rules';
import { prepareAnswer } from './normalization';
import { evaluateRule } from './rule-evaluator';
import { aliasRegistry, getChecklistRule } from './rule-store';
import { PRACTICE_SCORE, SCORE_DISCLAIMER, type GradingResult, type GradingStatus } from './types';

/**
 * 전체 수행 순서 채점.
 *
 * 사용자가 첫 항목부터 마지막 항목까지 쓴 답안을 학교 체크리스트와 맞춘다. 배열 인덱스 비교를 쓰지 않는다.
 *
 * 1. 분절: 줄을 문장·연결어미("~고 / ~며 / ~후 / ~다음 / ~뒤") 단위로 나눈다. 한 문장에 여러 행동이 있으면 나뉜다.
 * 2. 점수: 원본 행 i와 연속 분절 j..j+k(최대 4개를 합침)의 일치도 = 그 행 규칙의 개념 충족률.
 *    핵심 개념이 하나도 없으면 0, 반대 행동이 있으면 깎는다. 한 원본 행을 여러 줄에 나눠 쓴 경우가 합치기로 처리된다.
 * 3. 정렬: 순서를 지키는 최대 점수 정렬(LCS를 일반화한 동적 계획법). 행 건너뛰기 = 누락, 분절 건너뛰기 = 추가 문장.
 *    한 분절은 한 행에만 쓰인다(같은 답안을 여러 항목에 중복 사용해 점수를 부풀리지 않는다).
 *    반복 행동(손위생, 대상자 확인)은 같은 점수가 나오므로 앞뒤 행동과의 위치로 구분된다.
 * 4. 순서 밖 복구: 정렬에서 빠진 분절과 빠진 행을 다시 짝지어 "행동은 맞지만 순서 오류"로 표시한다.
 * 5. 중복: 이미 짝지어진 행과 다시 일치하는 분절은 중복으로 표시한다(점수 없음).
 *
 * 행동 정확도와 순서 정확도를 따로 보고한다. 앞 항목 하나를 빠뜨려도 뒤 항목은 연쇄 오답이 되지 않는다.
 */

export const SEQUENCE_MATCH_MIN = 0.34;
export const SEQUENCE_RECOVER_MIN = 0.5;
const MAX_MERGE = 4;

export interface AnswerSegment {
  index: number;
  lineIndex: number;
  text: string;
}

export interface SequenceGradingOptions {
  /** 이 행들만 채점한다(학습 범위). 없으면 실습 전체 */
  itemIds?: readonly string[];
}

export type SequenceItemStatus = 'in_order' | 'out_of_order' | 'missing' | 'not_applicable';

export interface SequenceItemResult {
  itemId: string;
  number: string;
  order: number;
  status: SequenceItemStatus;
  segmentIndexes: number[];
  /** 짝지어진 답안을 그 행 규칙으로 채점한 결과(누락·해당 없음이면 없음) */
  grade?: GradingResult;
  /** 일치도(0~1) */
  matchScore: number;
  /** 대응 관계가 약하거나 모호해 사용자 확인이 필요함 */
  requiresReview: boolean;
  reviewReason?: string;
}

export interface SequenceSegmentResult {
  segment: AnswerSegment;
  role: 'matched' | 'out_of_order' | 'duplicate' | 'extra';
  itemId?: string;
}

export interface SequenceResult {
  skillId: string;
  mode: GradingMode;
  items: SequenceItemResult[];
  segments: SequenceSegmentResult[];
  summary: {
    applicableItems: number;
    notApplicableItems: number;
    inOrder: number;
    outOfOrder: number;
    missing: number;
    duplicates: number;
    extras: number;
    gradeCounts: Record<GradingStatus, number>;
    /** 행동 정확도: (정답 + 부분×0.5) / 평가 대상 행(규칙 미작성·검토 필요 제외) */
    actionAccuracy: number | null;
    /** 순서 정확도: 순서대로 쓴 행 / 쓴 행 */
    orderAccuracy: number | null;
    practiceScore: number;
    /** 확정 점수를 낸 행 수(검토 필요·미채점은 제외) */
    scoredItems: number;
    maxPracticeScore: number;
    reviewRequired: number;
  };
  scoreDisclaimer: string;
}

const SPLIT = /(?<=[.;!?\n])(?<!\d\.)\s*|(?<=(?:고|며|후|다음|뒤),?)\s+/;

/** 줄 목록 → 분절 */
export function segmentAnswers(lines: readonly string[]): AnswerSegment[] {
  const out: AnswerSegment[] = [];
  lines.forEach((line, lineIndex) => {
    for (const piece of line.split(SPLIT)) {
      const text = piece.trim();
      if (text.replace(/[\s.,;]/g, '').length < 2) continue;
      out.push({ index: out.length, lineIndex, text });
    }
  });
  return out;
}

/** 행 하나와 답안 조각의 일치도 */
export function itemMatchScore(item: ChecklistItem, text: string, ctx: GradingContext): number {
  const rule = getChecklistRule(item.id);
  if (!rule || !ruleHasContent(rule)) return 0;
  const ev = evaluateRule(prepareAnswer(text), rule, aliasRegistry, ctx);
  const criticalHit =
    ev.concepts.some((c) => c.concept.critical && c.outcome === 'matched') ||
    ev.numerics.some((n) => n.rule.critical && n.outcome === 'ok') ||
    ev.groups.some((g) => g.group.critical && g.met);
  if (!criticalHit) return 0;
  const penalty = ev.contradictions.filter((h) => !h.uncertain && h.rule.severity !== 'minor').length * 0.4;
  return Math.max(0, ev.coverage - penalty);
}

function isApplicable(item: ChecklistItem, ctx: GradingContext): boolean {
  const rule = getChecklistRule(item.id);
  return !(rule?.itemCondition && conditionValue(rule.itemCondition, ctx) === false);
}

export function gradeSkillSequence(
  skillId: string,
  userAnswers: readonly string[],
  mode: GradingMode = DEFAULT_GRADING_MODE,
  context: GradingContext = {},
  options: SequenceGradingOptions = {},
): SequenceResult {
  if (!getSkillById(skillId)) throw new DataNotFoundError('skill', skillId);
  const scope = options.itemIds ? new Set(options.itemIds) : null;
  // 범위를 정하면 그 범위의 행만 채점한다(범위 밖 행은 누락으로 세지 않고, 범위 밖 같은 문구 행에 답이 붙지 않는다).
  const allItems = getChecklist(skillId).filter((i) => !scope || scope.has(i.id));
  const items = allItems.filter((i) => isApplicable(i, context));
  const segs = segmentAnswers(userAnswers);
  const n = items.length;
  const m = segs.length;

  // score[i][j][k-1]: 행 i ↔ 분절 j..j+k-1
  const cache = new Map<string, number>();
  const textOf = (j: number, k: number) => segs.slice(j, j + k).map((s) => s.text).join(' ');
  const score = (i: number, j: number, k: number): number => {
    const key = `${i}:${j}:${k}`;
    let v = cache.get(key);
    if (v === undefined) {
      v = itemMatchScore(items[i]!, textOf(j, k), context);
      cache.set(key, v);
    }
    return v;
  };

  // DP: best[i][j] = 행 0..i-1과 분절 0..j-1을 맞췄을 때 최대 점수
  const best: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  const move: Array<Array<{ di: number; dj: number } | null>> = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(null));
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      if (i === 0 && j === 0) continue;
      let bestV = -Infinity;
      let bestMove: { di: number; dj: number } | null = null;
      if (i > 0 && best[i - 1]![j]! > bestV) {
        bestV = best[i - 1]![j]!;
        bestMove = { di: 1, dj: 0 };
      }
      if (j > 0 && best[i]![j - 1]! - 1e-6 > bestV) {
        bestV = best[i]![j - 1]! - 1e-6;
        bestMove = { di: 0, dj: 1 };
      }
      if (i > 0) {
        for (let k = 1; k <= Math.min(MAX_MERGE, j); k++) {
          // 합치기는 앞 분절 하나만으로도 근거가 있을 때만(속도·과도한 합치기 방지)
          if (k > 1 && score(i - 1, j - k, 1) === 0 && score(i - 1, j - 1, 1) === 0) continue;
          const s = score(i - 1, j - k, k);
          if (s < SEQUENCE_MATCH_MIN) continue;
          // 같은 점수면 적게 합친 쪽을 고른다
          const v = best[i - 1]![j - k]! + s - (k - 1) * 0.01;
          if (v > bestV + 1e-9) {
            bestV = v;
            bestMove = { di: 1, dj: k };
          }
        }
      }
      best[i]![j] = bestV;
      move[i]![j] = bestMove;
    }
  }

  const assigned = new Map<number, number[]>(); // 행 → 분절
  const segRole = new Map<number, SequenceSegmentResult>();
  for (let i = n, j = m; i > 0 || j > 0; ) {
    const mv = move[i]![j]!;
    if (mv.di === 1 && mv.dj > 0) {
      const idx = Array.from({ length: mv.dj }, (_, t) => j - mv.dj + t);
      assigned.set(i - 1, idx);
      for (const s of idx) segRole.set(s, { segment: segs[s]!, role: 'matched', itemId: items[i - 1]!.id });
    }
    i -= mv.di;
    j -= mv.dj;
  }

  // 같은 줄 이어 붙이기: 짝지어진 분절과 같은 줄에서 바로 붙어 있는 남은 분절은 그 행의 덧붙임(괄호 설명 등)으로 본다.
  // 붙였을 때 일치도가 떨어지지 않을 때만 붙인다. 그 분절이 다른 행과 따로 강하게 맞으면 붙이지 않는다.
  const outOfOrder = new Set<number>();
  const attachTrailing = () => {
    let changed = true;
    while (changed) {
      changed = false;
      for (const [i, idx] of assigned) {
        const first = idx[0]!;
        const last = idx[idx.length - 1]!;
        for (const j of [last + 1, first - 1]) {
          const seg = segs[j];
          if (!seg || segRole.has(j) || seg.lineIndex !== segs[j === last + 1 ? last : first]!.lineIndex) continue;
          const ownMatch = items.some((_, other) => other !== i && !assigned.has(other) && score(other, j, 1) >= SEQUENCE_RECOVER_MIN);
          if (ownMatch) continue;
          const next = j === last + 1 ? [...idx, j] : [j, ...idx];
          const before = score(i, idx[0]!, idx.length);
          const after = itemMatchScore(items[i]!, next.map((s) => segs[s]!.text).join(' '), context);
          if (after + 1e-9 < before) continue;
          assigned.set(i, next);
          segRole.set(j, { segment: seg, role: outOfOrder.has(i) ? 'out_of_order' : 'matched', itemId: items[i]!.id });
          cache.set(`${i}:${next[0]}:${next.length}`, after);
          changed = true;
          break;
        }
        if (changed) break;
      }
    }
  };
  attachTrailing();

  // 순서 밖 복구: 남은 분절 × 남은 행, 점수 높은 순으로 짝짓기
  // 같은 줄의 연속 분절(최대 MAX_MERGE개)을 한 덩어리로도 본다: 긴 행을 한 줄에 쓰고 위치만 옮긴 경우
  const candidates: Array<{ i: number; j: number; k: number; s: number }> = [];
  for (let i = 0; i < n; i++) {
    if (assigned.has(i)) continue;
    for (let j = 0; j < m; j++) {
      for (let k = 1; k <= MAX_MERGE && j + k <= m; k++) {
        const last = segs[j + k - 1]!;
        if (segRole.has(j + k - 1) || last.lineIndex !== segs[j]!.lineIndex) break;
        const s = score(i, j, k);
        if (s >= SEQUENCE_RECOVER_MIN) candidates.push({ i, j, k, s });
      }
    }
  }
  candidates.sort((a, b) => b.s - a.s || a.k - b.k || a.j - b.j);
  for (const c of candidates) {
    const idx = Array.from({ length: c.k }, (_, t) => c.j + t);
    if (assigned.has(c.i) || idx.some((j) => segRole.has(j))) continue;
    assigned.set(c.i, idx);
    outOfOrder.add(c.i);
    for (const j of idx) segRole.set(j, { segment: segs[j]!, role: 'out_of_order', itemId: items[c.i]!.id });
  }
  // 순서 밖으로 복구한 행도 같은 줄의 덧붙임을 붙인다
  attachTrailing();

  // 남은 분절: 이미 짝지어진 행과 다시 일치하면 중복, 아니면 추가 문장
  for (const seg of segs) {
    if (segRole.has(seg.index)) continue;
    let dup: number | null = null;
    for (const [i] of assigned) if (score(i, seg.index, 1) >= SEQUENCE_RECOVER_MIN) dup = dup ?? i;
    segRole.set(seg.index, dup !== null ? { segment: seg, role: 'duplicate', itemId: items[dup]!.id } : { segment: seg, role: 'extra' });
  }

  const results: SequenceItemResult[] = allItems.map((item) => {
    const i = items.indexOf(item);
    if (i === -1) return { itemId: item.id, number: item.number, order: item.order, status: 'not_applicable', segmentIndexes: [], matchScore: 0, requiresReview: false };
    const idx = assigned.get(i);
    if (!idx) return { itemId: item.id, number: item.number, order: item.order, status: 'missing', segmentIndexes: [], matchScore: 0, requiresReview: false };
    const text = idx.map((s) => segs[s]!.text).join(' ');
    const rule = getChecklistRule(item.id)!;
    const grade = gradeWithRule('checklist', item.id, rule, item.originalText, text, mode, context);
    const s = idx.length === 1 ? score(i, idx[0]!, 1) : score(i, idx[0]!, idx.length);
    const weak = s < SEQUENCE_RECOVER_MIN;
    return {
      itemId: item.id,
      number: item.number,
      order: item.order,
      status: outOfOrder.has(i) ? 'out_of_order' : 'in_order',
      segmentIndexes: idx,
      grade,
      matchScore: s,
      requiresReview: weak || grade.status === 'uncertain',
      reviewReason: weak ? '답안과 원본 행의 대응이 약함 — 어느 항목인지 확인 필요' : grade.status === 'uncertain' ? '채점 판단 불확실' : undefined,
    };
  });

  const gradeCounts: Record<GradingStatus, number> = { correct: 0, partial: 0, incorrect: 0, unanswered: 0, uncertain: 0, not_applicable: 0, ungraded: 0 };
  let practice = 0;
  let scored = 0;
  for (const r of results) {
    const st: GradingStatus = r.status === 'not_applicable' ? 'not_applicable' : r.status === 'missing' ? 'unanswered' : r.grade!.status;
    gradeCounts[st]++;
    const p = PRACTICE_SCORE[st];
    if (p !== null) {
      practice += p;
      scored++;
    }
  }
  const inOrder = results.filter((r) => r.status === 'in_order').length;
  const ooo = results.filter((r) => r.status === 'out_of_order').length;
  const evaluated = gradeCounts.correct + gradeCounts.partial + gradeCounts.incorrect + gradeCounts.unanswered;
  const segResults = segs.map((s) => segRole.get(s.index)!);

  return {
    skillId,
    mode,
    items: results,
    segments: segResults,
    summary: {
      applicableItems: items.length,
      notApplicableItems: allItems.length - items.length,
      inOrder,
      outOfOrder: ooo,
      missing: results.filter((r) => r.status === 'missing').length,
      duplicates: segResults.filter((s) => s.role === 'duplicate').length,
      extras: segResults.filter((s) => s.role === 'extra').length,
      gradeCounts,
      actionAccuracy: evaluated === 0 ? null : (gradeCounts.correct + gradeCounts.partial * 0.5) / evaluated,
      orderAccuracy: inOrder + ooo === 0 ? null : inOrder / (inOrder + ooo),
      practiceScore: practice,
      scoredItems: scored,
      maxPracticeScore: scored * 2,
      reviewRequired: results.filter((r) => r.requiresReview).length,
    },
    scoreDisclaimer: SCORE_DISCLAIMER,
  };
}
