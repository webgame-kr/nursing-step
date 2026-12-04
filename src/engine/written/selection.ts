import { createRng, shuffle } from '../learning/random';
import type { StudyResult } from '../learning/types';
import { domainOf } from '../learning/types';
import type { WrittenCategory } from '../../types';
import { CATEGORY_LABEL, getWrittenQuestionBank, topicIdOfItem, type WrittenQuestion } from './question-bank';
import { getSkillById } from '../../repositories/database-repository';

/**
 * 수기 시험 출제 범위·순서·문항 수.
 * - 같은 문제를 중복 출제해 문항 수를 채우지 않는다. 가용 문제가 적으면 가능한 수만 낸다(availableCount로 안내).
 * - 임상 안전 검토 보류·규칙 없음 주제는 자동 출제하지 않는다(excluded로 알려 숨기지 않음).
 * - 계산 변형 문제는 계산 범위에서만 나온다(다른 범위는 주제당 기본 문제 하나).
 */

export type WrittenRange =
  | { kind: 'all' }
  | { kind: 'skill'; skillId: string }
  | { kind: 'category'; category: WrittenCategory }
  | { kind: 'manual'; topicIds: string[] }
  | { kind: 'topic'; topicId: string }
  | { kind: 'starred' }
  | { kind: 'wrong' }
  | { kind: 'calculation' }
  | { kind: 'descriptive' };

export type WrittenOrder = 'source' | 'random' | 'weak_first';

export const WRITTEN_ORDER_LABELS: Record<WrittenOrder, string> = {
  source: '자료집 순서',
  random: '무작위',
  weak_first: '취약 주제 우선',
};

export interface SelectionContext {
  starred?: ReadonlySet<string>;
  /** 이전 오답 주제(topicId) */
  wrongTopicIds?: ReadonlySet<string>;
  /** topicId → 취약 점수(클수록 취약) */
  weakness?: ReadonlyMap<string, number>;
}

export interface SelectionInput {
  range: WrittenRange;
  order: WrittenOrder;
  /** 원하는 문항 수. null이면 전부 */
  count: number | null;
  seed: number;
}

export interface SelectionOutput {
  questions: WrittenQuestion[];
  /** 범위 안에서 자동 출제 가능한 문제 수 */
  availableCount: number;
  /** 범위 안에 있지만 출제하지 않은 주제(이유 포함) */
  excluded: Array<{ topicId: string; title: string; reason: string }>;
}

export function rangeLabel(range: WrittenRange): string {
  switch (range.kind) {
    case 'all':
      return '전체 수기 자료';
    case 'skill':
      return `${getSkillById(range.skillId)?.name ?? range.skillId} 관련 주제`;
    case 'category':
      return `${CATEGORY_LABEL[range.category]} 카테고리`;
    case 'manual':
      return `직접 고른 주제 ${range.topicIds.length}개`;
    case 'topic':
      return '한 주제';
    case 'starred':
      return '별표 주제';
    case 'wrong':
      return '이전 오답 주제';
    case 'calculation':
      return '계산 문제';
    case 'descriptive':
      return '서술형 문제';
  }
}

function inRange(q: WrittenQuestion, range: WrittenRange, ctx: SelectionContext): boolean {
  switch (range.kind) {
    case 'all':
      return true;
    case 'skill':
      return q.relatedSkillIds.includes(range.skillId);
    case 'category':
      return q.category === range.category;
    case 'manual':
      return range.topicIds.includes(q.topicId);
    case 'topic':
      return q.topicId === range.topicId;
    case 'starred':
      return !!ctx.starred?.has(q.itemId);
    case 'wrong':
      return !!ctx.wrongTopicIds?.has(q.topicId);
    case 'calculation':
      return q.kind === 'calculation';
    case 'descriptive':
      return q.kind === 'descriptive' || q.kind === 'comparison' || q.asksReason;
  }
}

/** 범위 안의 후보(출제 가능 + 제외 목록) */
export function candidatesFor(range: WrittenRange, ctx: SelectionContext = {}): { usable: WrittenQuestion[]; excluded: SelectionOutput['excluded'] } {
  const bank = getWrittenQuestionBank().filter((q) => inRange(q, range, ctx));
  const withVariants = range.kind === 'calculation';
  const excluded: SelectionOutput['excluded'] = [];
  const usable: WrittenQuestion[] = [];
  for (const q of bank) {
    if (q.isVariant && !withVariants) continue;
    if (q.availability !== 'gradable') {
      if (!excluded.some((e) => e.topicId === q.topicId)) excluded.push({ topicId: q.topicId, title: q.title, reason: q.holdReason ?? q.availability });
      continue;
    }
    usable.push(q);
  }
  return { usable, excluded };
}

export function orderQuestions(qs: readonly WrittenQuestion[], order: WrittenOrder, seed: number, ctx: SelectionContext = {}): WrittenQuestion[] {
  const bySource = [...qs].sort((a, b) => a.sourceOrder - b.sourceOrder);
  if (order === 'source') return bySource;
  if (order === 'random') return shuffle(bySource, createRng(seed));
  const w = ctx.weakness ?? new Map<string, number>();
  return bySource.map((q, i) => ({ q, i, s: w.get(q.topicId) ?? 0 })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.q);
}

export function selectWrittenQuestions(input: SelectionInput, ctx: SelectionContext = {}): SelectionOutput {
  const { usable, excluded } = candidatesFor(input.range, ctx);
  const ordered = orderQuestions(usable, input.order, input.seed, ctx);
  const n = input.count === null ? ordered.length : Math.max(0, Math.min(input.count, ordered.length));
  return { questions: ordered.slice(0, n), availableCount: usable.length, excluded };
}

/**
 * 저장된 수기 결과에서 주제별 취약 점수와 가장 최근 판정이 틀린 주제.
 * 오답 +2 · 부분 +1 · 정답 −1. 자기평가·검토 필요·미채점은 세지 않는다.
 */
export function writtenHistory(results: readonly StudyResult[]): { wrongTopicIds: Set<string>; weakness: Map<string, number> } {
  const weakness = new Map<string, number>();
  const latest = new Map<string, boolean>();
  const sorted = [...results].filter((r) => domainOf(r) === 'written').sort((a, b) => a.finishedAt.localeCompare(b.finishedAt));
  for (const r of sorted) {
    for (const row of r.rows) {
      if (row.judgedBy === 'self' || row.judgedBy === 'peer') continue;
      const topicId = topicIdOfItem(row.itemId);
      if (!topicId) continue;
      const add = row.status === 'incorrect' ? 2 : row.status === 'partial' ? 1 : row.status === 'correct' ? -1 : 0;
      if (add !== 0) weakness.set(topicId, (weakness.get(topicId) ?? 0) + add);
      if (row.status === 'incorrect' || row.status === 'partial' || row.status === 'missing') latest.set(topicId, true);
      else if (row.status === 'correct') latest.set(topicId, false);
    }
  }
  return { wrongTopicIds: new Set([...latest].filter(([, w]) => w).map(([t]) => t)), weakness };
}
