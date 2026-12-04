import { gradeChecklistAnswer, type GradingResult } from '../../../engine/grading';
import {
  fillBlanks,
  firstAttempt,
  generateBlankQuestions,
  rowFromChoice,
  rowFromGrade,
  type BlankQuestion,
  type BlankSkip,
  type ResultRow,
  type StudySession,
} from '../../../engine/learning';
import { getChecklistItem } from '../../../repositories/database-repository';
import type { FinalizeOutput, ModeInitInput } from '../types';
import { gradingContextOf } from '../types';

export interface BlankState {
  questions: BlankQuestion[];
  skipped: BlankSkip[];
  /** 문제 인덱스 → 빈칸 답 */
  answers: Record<string, string[]>;
  /** 문제 인덱스 → 한 번 이상 확인함 */
  checked: Record<string, boolean>;
}

export const blankKey = (q: BlankQuestion) => `blank:${q.itemId}`;

export function initBlank(input: ModeInitInput): BlankState {
  const { questions, skipped } = generateBlankQuestions(input.items, input.difficulty, input.seed);
  return { questions, skipped, answers: {}, checked: {} };
}

/** 빈칸을 채운 문장을 채점 엔진으로 채점 */
export function gradeFilled(session: StudySession<BlankState>, q: BlankQuestion, filled: string): GradingResult {
  return gradeChecklistAnswer(q.itemId, filled, session.gradingMode, gradingContextOf(session));
}

export function fillQuestion(q: BlankQuestion, answers: readonly string[]): string {
  const item = getChecklistItem(q.itemId);
  return fillBlanks(item?.originalText ?? '', q.spans, answers);
}

export function unansweredRow(key: string, itemId: string): ResultRow {
  return { ...rowFromChoice(key, itemId, '', false), judgedBy: 'auto' };
}

/** 첫 확인 답으로 결과를 만든다(다시 맞힌 답으로 점수를 올리지 않는다) */
export function finalizeBlank(session: StudySession<BlankState>): FinalizeOutput {
  const rows = session.modeState.questions.map((q) => {
    const key = blankKey(q);
    const first = firstAttempt(session as StudySession, key);
    if (!first) return unansweredRow(key, q.itemId);
    const grade = gradeFilled(session, q, first.answer);
    return rowFromGrade(key, q.itemId, grade, { firstAttemptCorrect: grade.status === 'correct' });
  });
  return { rows, orderMatters: false, partial: rows.some((r) => r.status === 'unanswered'), gradingModeUsed: true };
}
