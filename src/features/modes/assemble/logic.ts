import { gradeSkillSequence } from '../../../engine/grading';
import {
  actionKeyOf,
  buildCardGroups,
  historyOf,
  placedToLines,
  pushHistory,
  redo,
  rowsFromSequence,
  undo,
  type CardGroup,
  type History,
  type StudySession,
} from '../../../engine/learning';
import type { ChecklistItem } from '../../../types';
import { gradingContextOf, type FinalizeOutput, type ModeInitInput, type ModeOptions } from '../types';

/** 전체 순서 조립(D) 상태. 놓은 순서는 행동 키로 저장한다(같은 문구의 어느 항목인지는 따지지 않음). */
export interface AssembleOptions {
  /** 정답 여부 숨김(실전은 항상 숨김) */
  hideCorrectness: boolean;
  /** 최소 힌트: 남은 카드 수만 보임 */
  minimalHint: boolean;
  /** 카드를 다 놓지 않아도 제출 가능 */
  allowPartial: boolean;
}

export interface AssembleState {
  deckOrder: string[];
  placed: string[];
  past: string[][];
  future: string[][];
  options: AssembleOptions;
  /** 중간 확인을 누른 횟수(기록용) */
  checks: number;
}

export function assembleDefaultOptions(difficulty: string): ModeOptions {
  return { hideCorrectness: difficulty === 'exam', minimalHint: false, allowPartial: true };
}

export function assembleInit(input: ModeInitInput): AssembleState {
  const groups = buildCardGroups(input.items, input.seed);
  const exam = input.difficulty === 'exam';
  return {
    deckOrder: groups.map((g) => g.actionKey),
    placed: [],
    past: [],
    future: [],
    options: {
      hideCorrectness: exam || input.options.hideCorrectness === true,
      minimalHint: input.options.minimalHint === true,
      allowPartial: input.options.allowPartial !== false,
    },
    checks: 0,
  };
}

/** 세션의 항목·시드로 카드 묶음을 다시 만든다(결정적) */
export function groupsOf(items: readonly ChecklistItem[], seed: number): CardGroup[] {
  return buildCardGroups(items, seed);
}

export function historyFromState(s: AssembleState): History<string[]> {
  return { past: s.past, present: s.placed, future: s.future };
}
export function stateWithHistory(s: AssembleState, h: History<string[]>): AssembleState {
  return { ...s, past: h.past, placed: h.present, future: h.future };
}
export function applyPlaced(s: AssembleState, next: string[]): AssembleState {
  if (next.length === s.placed.length && next.every((k, i) => k === s.placed[i])) return s;
  return stateWithHistory(s, pushHistory(historyFromState(s), next));
}
export function undoState(s: AssembleState): AssembleState {
  return stateWithHistory(s, undo(historyFromState(s)));
}
export function redoState(s: AssembleState): AssembleState {
  return stateWithHistory(s, redo(historyFromState(s)));
}
export function resetState(s: AssembleState): AssembleState {
  return stateWithHistory(s, pushHistory(historyFromState(s), []));
}
export { historyOf };

/** 중간 확인: 놓은 위치마다 기대 행동 키와 같은지(실전·정답 숨김에서는 쓰지 않음) */
export function positionChecks(items: readonly ChecklistItem[], placed: readonly string[]): boolean[] {
  const expected = items.map(actionKeyOf);
  return placed.map((k, i) => expected[i] === k);
}

export function assembleFinalize(session: StudySession<AssembleState>, items: ChecklistItem[]): FinalizeOutput {
  const groups = groupsOf(items, session.seed);
  const lines = placedToLines(groups, session.modeState.placed).filter((l) => l.trim() !== '');
  const seq = gradeSkillSequence(session.skillId, lines, session.gradingMode, gradingContextOf(session), { itemIds: session.selectedItemIds });
  return {
    rows: rowsFromSequence(seq),
    orderMatters: true,
    sequence: seq,
    partial: session.modeState.placed.length < items.length,
    gradingModeUsed: true,
  };
}
