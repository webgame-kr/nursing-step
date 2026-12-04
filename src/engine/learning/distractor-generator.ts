import { handHygieneKindOf } from '../../domain/checklist/numbering';
import { getChecklist } from '../../repositories/database-repository';
import { gradeChecklistAnswer, type GradingContext } from '../grading';
import type { ChecklistItem } from '../../types';
import { isClosingItem, isPatientIdItem, isPrepItem } from './range-selector';
import { createRng, deriveSeed, shuffle } from './random';

/**
 * 다음 행동 선택(C) 보기 만들기.
 * - 오답 보기는 같은 실습의 실제 체크리스트 행동만 쓴다(지어낸 문장 없음).
 * - 원본 번호는 보기에 넣지 않는다(화면도 번호를 보이지 않는다).
 * - 정답 위치는 시드 난수로 섞는다.
 * - 같은 문구(또는 같은 종류 손위생처럼 구분할 수 없는) 보기를 두 번 넣지 않는다.
 * - 채점 엔진이 정답 행의 답으로 인정하는 문장(같은 뜻)은 오답 보기로 쓰지 않는다.
 * - 쓸 수 있는 보기가 모자라면 보기 수를 줄인다(가짜 보기로 채우지 않는다).
 */

export interface ChoiceOption {
  /** 보기의 근거 항목(같은 문구 묶음 중 대표) */
  itemId: string;
  text: string;
  /** 같은 행동 묶음 키 */
  actionKey: string;
}

/** 공백·문장부호를 뺀 비교용 문자열 */
export function compactText(text: string): string {
  return text.replace(/[\s.,;:·'"‘’“”()]/g, '');
}

/**
 * 구분할 수 없는 행동 묶음 키. 같은 종류의 손위생(물·비누 / 손소독제)은 문구가 조금 달라도
 * ("실시한다"·"시행한다", "장갑을 벗은 후") 학습자가 구분할 수 없으므로 같은 행동으로 본다.
 * 그 밖에는 공백·문장부호를 뺀 원문이 같으면 같은 행동이다.
 */
export function actionKeyOf(item: ChecklistItem): string {
  const hh = handHygieneKindOf(item);
  if (hh && compactText(item.originalText).length <= 16) return `hh:${hh}`;
  return `t:${compactText(item.originalText)}`;
}

export type DistractorSource = 'near' | 'hand_hygiene' | 'patient_id' | 'prep' | 'closing' | 'other';

interface Candidate {
  item: ChecklistItem;
  source: DistractorSource;
  priority: number;
}

export interface NextChoiceQuestion {
  /** 정답 항목 */
  targetId: string;
  options: ChoiceOption[];
  /** options 안 정답 위치 */
  correctIndex: number;
  /** 보기 수가 요청보다 적은 경우 이유 */
  reducedReason: string | null;
}

/** 오답 후보(우선순위 순). 정답과 같은 행동·같은 뜻인 문장은 뺀다. */
export function distractorCandidates(target: ChecklistItem, ctx: GradingContext = {}): Candidate[] {
  const all = getChecklist(target.id.split(':')[0]!);
  const idx = all.findIndex((i) => i.id === target.id);
  const targetKey = actionKeyOf(target);
  const out: Candidate[] = [];
  const push = (item: ChecklistItem, source: DistractorSource, priority: number) => out.push({ item, source, priority });

  all.forEach((item, k) => {
    if (item.id === target.id) return;
    const dist = Math.abs(k - idx);
    if (dist <= 3) push(item, 'near', dist);
    else if (handHygieneKindOf(item)) push(item, 'hand_hygiene', 4);
    else if (isPatientIdItem(item)) push(item, 'patient_id', 4);
    else if (isPrepItem(item)) push(item, 'prep', 5);
    else if (isClosingItem(item)) push(item, 'closing', 5);
    else push(item, 'other', 6 + dist / 100);
  });

  const seen = new Set<string>([targetKey]);
  const result: Candidate[] = [];
  for (const c of out.sort((a, b) => a.priority - b.priority || a.item.order - b.item.order)) {
    const key = actionKeyOf(c.item);
    if (seen.has(key)) continue;
    // 채점 엔진이 정답 행의 답으로 인정하는 문장은 오답 보기가 될 수 없다
    const g = gradeChecklistAnswer(target.id, c.item.originalText, 'concept', ctx);
    if (g.status === 'correct' || g.status === 'partial') continue;
    seen.add(key);
    result.push(c);
  }
  return result;
}

export function buildNextChoiceQuestion(
  target: ChecklistItem,
  optionCount: number,
  seed: number,
  ctx: GradingContext = {},
): NextChoiceQuestion {
  const rng = createRng(deriveSeed(seed, target.id));
  const cands = distractorCandidates(target, ctx);
  // 가까운 행동을 먼저 쓰되, 매번 같은 보기만 나오지 않게 우선순위 묶음 안에서 섞는다
  const near = shuffle(cands.filter((c) => c.priority <= 3), rng);
  const typed = shuffle(cands.filter((c) => c.priority > 3 && c.priority < 6), rng);
  const rest = cands.filter((c) => c.priority >= 6);
  const want = Math.max(1, optionCount - 1);
  // 가까운 행동 최대 절반 + 손위생·대상자 확인·준비·정리 + 나머지
  const nearTake = near.slice(0, Math.max(1, Math.ceil(want / 2)));
  const pool = [...nearTake, ...typed, ...near.slice(nearTake.length), ...rest];
  const picked = pool.slice(0, want);
  const options: ChoiceOption[] = shuffle(
    [target, ...picked.map((c) => c.item)].map((item) => ({ itemId: item.id, text: item.originalText, actionKey: actionKeyOf(item) })),
    rng,
  );
  const correctIndex = options.findIndex((o) => o.itemId === target.id);
  return {
    targetId: target.id,
    options,
    correctIndex,
    reducedReason: options.length < optionCount ? `서로 다른 실제 행동이 ${options.length - 1}개뿐이라 보기를 ${options.length}개로 줄였습니다.` : null,
  };
}

/**
 * 실전 행동 보드: 고른 범위의 행동을 같은 행동끼리 묶어 한 번씩만 보이고, 시드로 한 번 섞는다.
 * 고를 때마다 보드가 바뀌지 않는다(다음 정답을 암시하지 않음). 같은 행동을 여러 번 고를 수 있다.
 */
export interface ActionBoardEntry {
  actionKey: string;
  text: string;
  /** 이 행동에 해당하는 범위 안 항목 수(반복 행동) */
  itemIds: string[];
}

export function buildActionBoard(items: readonly ChecklistItem[], seed: number): ActionBoardEntry[] {
  const groups = new Map<string, ActionBoardEntry>();
  for (const item of items) {
    const key = actionKeyOf(item);
    const g = groups.get(key);
    if (g) g.itemIds.push(item.id);
    else groups.set(key, { actionKey: key, text: item.originalText, itemIds: [item.id] });
  }
  return shuffle([...groups.values()], createRng(deriveSeed(seed, 'board')));
}
