import { gradeChecklistAnswer, gradeSkillSequence, type GradingResult } from '../../../engine/grading';
import { firstAttempt, rowFromChoice, rowFromGrade, rowsFromSequence, type StudySession } from '../../../engine/learning';
import type { FinalizeOutput, ModeInitInput } from '../types';
import { gradingContextOf } from '../types';

export interface StepLine {
  id: string;
  text: string;
}

export interface StepWriteState {
  /** 기본·심화: 항목 ID → 쓰는 중인 답(자동 임시 저장) */
  drafts: Record<string, string>;
  /** 실전: 사용자가 쓴 단계 목록 */
  lines: StepLine[];
  /** 새 줄 ID용 */
  nextLineId: number;
}

export const stepKey = (itemId: string) => `step:${itemId}`;

export function initStepWrite(_input: ModeInitInput): StepWriteState {
  return { drafts: {}, lines: [{ id: 'l1', text: '' }], nextLineId: 2 };
}

export function gradeStep(session: StudySession<StepWriteState>, itemId: string, answer: string): GradingResult {
  return gradeChecklistAnswer(itemId, answer, session.gradingMode, gradingContextOf(session));
}

export function examLines(state: StepWriteState): string[] {
  return state.lines.map((l) => l.text.trim()).filter(Boolean);
}

export function finalizeStepWrite(session: StudySession<StepWriteState>): FinalizeOutput {
  if (session.difficulty === 'exam') {
    const lines = examLines(session.modeState);
    const sequence = gradeSkillSequence(session.skillId, lines, session.gradingMode, gradingContextOf(session), { itemIds: session.selectedItemIds });
    return {
      rows: rowsFromSequence(sequence),
      orderMatters: true,
      sequence,
      partial: sequence.items.some((i) => i.status === 'missing'),
      gradingModeUsed: true,
    };
  }
  // 기본·심화: 각 단계의 첫 확인 답으로 채점(다시 써서 맞힌 답으로 점수를 올리지 않음)
  const rows = session.selectedItemIds.map((itemId) => {
    const key = stepKey(itemId);
    const first = firstAttempt(session as StudySession, key);
    if (!first) return { ...rowFromChoice(key, itemId, '', false), judgedBy: 'auto' as const };
    const grade = gradeStep(session, itemId, first.answer);
    return rowFromGrade(key, itemId, grade, { firstAttemptCorrect: grade.status === 'correct' });
  });
  return { rows, orderMatters: false, partial: rows.some((r) => r.status === 'unanswered'), gradingModeUsed: true };
}
