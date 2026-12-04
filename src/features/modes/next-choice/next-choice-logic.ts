import { gradeSkillSequence } from '../../../engine/grading';
import {
  actionKeyOf,
  buildActionBoard,
  rowFromChoice,
  rowsFromSequence,
  type StudySession,
} from '../../../engine/learning';
import { getChecklist, getChecklistItem } from '../../../repositories/database-repository';
import type { ChecklistItem } from '../../../types';
import { gradingContextOf, type FinalizeOutput, type ModeInitInput, type ModeOptions } from '../types';

/**
 * C 다음 행동 선택.
 * 학습(기본·심화): 범위의 첫 행부터 마지막 행까지 순서대로 묻는다(섞지 않음). 즉시 피드백, 다시 고르기 허용.
 *   결과는 첫 선택으로 판정한다(다시 골라 맞혀도 첫 오답은 오답). 첫 답과 고친 답은 시도 기록에 모두 남는다.
 * 실전: 섞인 행동 보드에서 수행 순서대로 고른다. 맞았는지 보이지 않고, 보드는 바뀌지 않는다. 같은 행동을 여러 번 고를 수 있다.
 *   제출하면 고른 순서를 전체 순서 채점(gradeSkillSequence)으로 채점한다.
 */

export interface NextChoiceState {
  optionCount: number;
  /** 기본: 바로 앞 원문 행을 보여 준다 */
  showPrevious: boolean;
  pos: number;
  /** 실전: 고른 행동 키 순서 */
  picks: string[];
}

export function nextChoiceDefaultOptions(difficulty: string): ModeOptions {
  return { optionCount: difficulty === 'advanced' ? 6 : 4 };
}

export function nextChoiceInit(input: ModeInitInput): NextChoiceState {
  const n = Number(input.options.optionCount);
  return {
    optionCount: input.difficulty === 'exam' ? 0 : Math.min(6, Math.max(3, Number.isFinite(n) ? n : 4)),
    showPrevious: input.difficulty === 'basic',
    pos: 0,
    picks: [],
  };
}

export const questionKeyOf = (itemId: string) => `next:${itemId}`;

/** 원본 체크리스트에서 바로 앞 행(범위 밖이어도 원본 순서 그대로) */
export function previousOriginal(item: ChecklistItem): ChecklistItem | undefined {
  const all = getChecklist(item.id.split(':')[0]!);
  const k = all.findIndex((i) => i.id === item.id);
  return k > 0 ? all[k - 1] : undefined;
}

/** 이 문제의 시도 기록(오래된 순) */
export function attemptsOf(session: StudySession<NextChoiceState>, itemId: string) {
  return session.attemptHistory.filter((a) => a.questionKey === questionKeyOf(itemId));
}

export function isSolved(session: StudySession<NextChoiceState>, itemId: string): boolean {
  return attemptsOf(session, itemId).some((a) => a.correct === true);
}

export function boardOf(session: StudySession<NextChoiceState>, items: readonly ChecklistItem[]) {
  return buildActionBoard(items, session.seed);
}

export function picksToLines(session: StudySession<NextChoiceState>, items: readonly ChecklistItem[]): string[] {
  const text = new Map(boardOf(session, items).map((b) => [b.actionKey, b.text]));
  return session.modeState.picks.map((k) => text.get(k) ?? '');
}

export function nextChoiceFinalize(session: StudySession<NextChoiceState>, items: ChecklistItem[]): FinalizeOutput {
  if (session.difficulty === 'exam') {
    const seq = gradeSkillSequence(session.skillId, picksToLines(session, items), session.gradingMode, gradingContextOf(session), {
      itemIds: session.selectedItemIds,
    });
    return { rows: rowsFromSequence(seq), orderMatters: true, sequence: seq, partial: session.modeState.picks.length < items.length, gradingModeUsed: true };
  }
  const rows = items.map((item) => {
    const atts = attemptsOf(session, item.id);
    const first = atts[0];
    if (!first) return rowFromChoice(questionKeyOf(item.id), item.id, '', false);
    const firstOk = first.correct === true;
    const row = rowFromChoice(questionKeyOf(item.id), item.id, first.answer, firstOk, { firstAttemptCorrect: firstOk });
    if (!firstOk && atts.some((a) => a.correct === true)) row.feedback = [`첫 선택은 오답, ${atts.length}번째 선택에서 맞힘`];
    else if (!firstOk) row.feedback = ['맞는 행동을 고르지 못함'];
    return row;
  });
  return { rows, orderMatters: false, partial: items.some((i) => attemptsOf(session, i.id).length === 0), gradingModeUsed: false };
}

/** 고른 보기가 정답 행동인가(같은 행동 묶음이면 정답) */
export function isCorrectChoice(targetId: string, optionItemId: string): boolean {
  const t = getChecklistItem(targetId);
  const o = getChecklistItem(optionItemId);
  return !!t && !!o && actionKeyOf(t) === actionKeyOf(o);
}
