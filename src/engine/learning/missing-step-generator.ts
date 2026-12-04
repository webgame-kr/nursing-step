import { handHygieneKindOf } from '../../domain/checklist/numbering';
import type { ChecklistItem } from '../../types';
import type { GradingContext } from '../grading';
import { actionKeyOf, buildNextChoiceQuestion, type ChoiceOption } from './distractor-generator';
import { isClosingItem, isConditionalItem, isPatientIdItem, isPrepItem } from './range-selector';
import { createRng, deriveSeed, shuffle } from './random';

/**
 * 누락 항목 찾기(F).
 * 고른 범위에서 행을 빼고 나머지를 원본 순서대로 보인다. 사용자는 빠진 행의 내용과 위치를 답한다.
 * - 조건부 항목(분기·기관 지침 필요시)은 빼는 후보에서 제외한다(상황에 따라 원래 없을 수 있음).
 * - 위치 판정은 행동 키 순서로 한다: 같은 행동이 붙어 있으면 그 앞뒤 어느 쪽에 넣어도 같은 순서이므로 모두 정답.
 */

export type MissingType = 'one' | 'two' | 'hand_hygiene' | 'patient_id' | 'prep' | 'closing';

export const MISSING_TYPE_LABELS: Record<MissingType, string> = {
  one: '한 행 누락',
  two: '두 행 누락',
  hand_hygiene: '손위생 누락',
  patient_id: '대상자 확인 누락',
  prep: '준비 단계 누락',
  closing: '마무리 단계 누락',
};

export interface MissingBlank {
  itemId: string;
  /** shownIds 안에서 이 행이 들어갈 자리(이 인덱스 앞. shownIds.length면 맨 뒤) */
  gapIndex: number;
  options: ChoiceOption[];
}

export interface MissingQuestion {
  key: string;
  type: MissingType;
  shownIds: string[];
  blanks: MissingBlank[];
}

function candidatesFor(type: MissingType, items: readonly ChecklistItem[]): ChecklistItem[] {
  const base = items.filter((i) => !isConditionalItem(i));
  switch (type) {
    case 'one':
    case 'two':
      return base;
    case 'hand_hygiene':
      return base.filter((i) => handHygieneKindOf(i) !== null);
    case 'patient_id':
      return base.filter(isPatientIdItem);
    case 'prep':
      return base.filter(isPrepItem);
    case 'closing':
      return base.filter(isClosingItem);
  }
}

export function availableMissingTypes(items: readonly ChecklistItem[]): MissingType[] {
  const types: MissingType[] = ['one', 'two', 'hand_hygiene', 'patient_id', 'prep', 'closing'];
  return types.filter((t) => {
    const n = candidatesFor(t, items).length;
    return items.length >= 3 && (t === 'two' ? n >= 2 && items.length >= 4 : n >= 1);
  });
}

export function generateMissingQuestions(
  items: readonly ChecklistItem[],
  type: MissingType,
  count: number,
  seed: number,
  ctx: GradingContext = {},
): MissingQuestion[] {
  const rng = createRng(deriveSeed(seed, `missing:${type}`));
  const cands = shuffle(candidatesFor(type, items), rng);
  const per = type === 'two' ? 2 : 1;
  const out: MissingQuestion[] = [];
  for (let q = 0; q < count && (q + 1) * per <= cands.length; q++) {
    const removed = cands.slice(q * per, q * per + per).sort((a, b) => a.order - b.order);
    const removedSet = new Set(removed.map((r) => r.id));
    const shown = items.filter((i) => !removedSet.has(i.id));
    const blanks: MissingBlank[] = removed.map((r) => {
      // 자리: r보다 앞에 있는 보이는 행 수
      const gapIndex = shown.filter((s) => s.order < r.order).length;
      const choice = buildNextChoiceQuestion(r, 4, deriveSeed(seed, `${type}:${q}`), ctx);
      return { itemId: r.id, gapIndex, options: choice.options };
    });
    out.push({ key: `${type}:${q}:${removed.map((r) => r.id).join('+')}`, type, shownIds: shown.map((s) => s.id), blanks });
  }
  return out;
}

/**
 * 위치 판정. 사용자가 고른 자리(gap)에 빠진 행을 넣었을 때 행동 순서가 원본(다른 빠진 행은 뺀 상태)과 같으면 정답.
 */
export function isGapPositionCorrect(
  q: MissingQuestion,
  blank: MissingBlank,
  chosenGap: number,
  byId: (id: string) => ChecklistItem | undefined,
): boolean {
  const key = (id: string) => actionKeyOf(byId(id)!);
  const shownKeys = q.shownIds.map(key);
  const expected = [...shownKeys];
  expected.splice(blank.gapIndex, 0, key(blank.itemId));
  const actual = [...shownKeys];
  if (chosenGap < 0 || chosenGap > shownKeys.length) return false;
  actual.splice(chosenGap, 0, key(blank.itemId));
  return expected.join('|') === actual.join('|');
}
