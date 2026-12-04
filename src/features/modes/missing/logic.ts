import { gradeChecklistAnswer, type GradingResult } from '../../../engine/grading';
import {
  actionKeyOf,
  availableMissingTypes,
  firstAttempt,
  generateMissingQuestions,
  isGapPositionCorrect,
  rowFromChoice,
  rowFromGrade,
  type MissingBlank,
  type MissingQuestion,
  type MissingType,
  type ResultRow,
  type StudySession,
} from '../../../engine/learning';
import { getChecklistItem } from '../../../repositories/database-repository';
import type { FinalizeOutput, ModeInitInput, ModeOptions } from '../types';
import { gradingContextOf } from '../types';

export type AnswerStyle = 'choice' | 'text';

export interface BlankAnswer {
  /** 고른 보기 인덱스(choice) */
  choice?: number;
  /** 쓴 답(text) */
  text?: string;
  /** 고른 자리(심화). 기본은 자리가 주어진다 */
  gap?: number;
}

export interface MissingState {
  type: MissingType | null;
  style: AnswerStyle;
  questions: MissingQuestion[];
  /** 문제 키 → 빠진 항목 ID → 답 */
  answers: Record<string, Record<string, BlankAnswer>>;
  checked: Record<string, boolean>;
}

export const MISSING_DEFAULTS: ModeOptions = { type: 'one', style: 'choice', count: 3 };

export const contentKey = (q: MissingQuestion, b: MissingBlank) => `${q.key}:${b.itemId}`;
export const positionKey = (q: MissingQuestion, b: MissingBlank) => `${contentKey(q, b)}#pos`;

export function initMissing(input: ModeInitInput): MissingState {
  const avail = availableMissingTypes(input.items);
  const wanted = String(input.options.type ?? 'one') as MissingType;
  const type = avail.includes(wanted) ? wanted : (avail[0] ?? null);
  const style: AnswerStyle = input.options.style === 'text' ? 'text' : 'choice';
  const count = Math.max(1, Math.min(5, Number(input.options.count ?? 3) || 3));
  const ctx = Object.keys(input.conditions).length > 0 ? { scenario: { conditions: input.conditions } } : {};
  const questions = type ? generateMissingQuestions(input.items, type, count, input.seed, ctx) : [];
  return { type, style, questions, answers: {}, checked: {} };
}

const byId = (id: string) => getChecklistItem(id);

/** 내용 판정. choice: 같은 행동인가, text: 채점 엔진 */
export function judgeContent(
  session: StudySession<MissingState>,
  b: MissingBlank,
  answer: string,
): { ok: boolean; grade: GradingResult | null } {
  if (session.modeState.style === 'choice') {
    const item = byId(b.itemId)!;
    const opt = b.options.find((o) => o.text === answer);
    return { ok: !!opt && opt.actionKey === actionKeyOf(item), grade: null };
  }
  const grade = gradeChecklistAnswer(b.itemId, answer, session.gradingMode, gradingContextOf(session));
  return { ok: grade.status === 'correct', grade };
}

/** 위치 판정. 기본(자리가 주어짐)은 항상 맞음 */
export function judgePosition(session: StudySession<MissingState>, q: MissingQuestion, b: MissingBlank, gap: number | undefined): boolean {
  if (session.difficulty !== 'advanced') return true;
  if (gap === undefined) return false;
  return isGapPositionCorrect(q, b, gap, byId);
}

export function answerTextOf(state: MissingState, b: MissingBlank, a: BlankAnswer | undefined): string {
  if (!a) return '';
  if (state.style === 'choice') return a.choice === undefined ? '' : (b.options[a.choice]?.text ?? '');
  return a.text ?? '';
}

/** 첫 확인 답으로 결과 행을 만든다 */
export function finalizeMissing(session: StudySession<MissingState>): FinalizeOutput {
  const rows: ResultRow[] = [];
  const s = session as StudySession;
  for (const q of session.modeState.questions) {
    for (const b of q.blanks) {
      const key = contentKey(q, b);
      const first = firstAttempt(s, key);
      if (!first) {
        rows.push({ ...rowFromChoice(key, b.itemId, '', false), judgedBy: session.modeState.style === 'choice' ? 'choice' : 'auto' });
        continue;
      }
      const posAttempt = firstAttempt(s, positionKey(q, b));
      const posOk = session.difficulty !== 'advanced' ? true : posAttempt?.correct === true;
      const userPosition = posAttempt ? Number(posAttempt.answer) + 1 : null;
      const { ok, grade } = judgeContent(session, b, first.answer);
      if (grade) {
        const row = rowFromGrade(key, b.itemId, grade, { orderError: !posOk, userPosition, firstAttemptCorrect: ok && posOk });
        rows.push(grade.status === 'correct' && !posOk ? { ...row, status: 'partial' } : row);
      } else {
        const row = rowFromChoice(key, b.itemId, first.answer, ok, { firstAttemptCorrect: ok && posOk, orderError: ok && !posOk, userPosition });
        rows.push(ok && !posOk ? { ...row, status: 'partial', feedback: ['내용은 맞지만 빠진 위치가 틀렸습니다.'] } : row);
      }
    }
  }
  return { rows, orderMatters: false, partial: rows.some((r) => r.status === 'unanswered'), gradingModeUsed: session.modeState.style === 'text' };
}
