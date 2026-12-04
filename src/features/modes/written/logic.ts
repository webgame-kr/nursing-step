import {
  baseQuestionOf,
  generateWrittenBlanks,
  getWrittenQuestion,
  baseQuestions,
  gradeWrittenQuestion,
  judgeWrittenBlanks,
  questionsOfTopic,
  topicIdOfItem,
  writtenRow,
  writtenSelfRow,
  type WrittenBlankQuestion,
  type WrittenQuestion,
} from '../../../engine/written';
import { firstAttempt, lastAttempt, type ResultRow, type StudySession } from '../../../engine/learning';
import type { FinalizeOutput, ModeInitInput } from '../types';

/**
 * 수기 모드(STEP 5)의 순수 로직. 화면은 상태를 바꾸고, 채점은 finalize에서 engine/written(→ gradeWrittenAnswer)으로 한다.
 * 문제 목록(questionIds)은 세션을 만들 때 정해 저장한다. 새로고침해도 문제·순서가 바뀌지 않는다.
 */

/** 설정 화면이 고른 문제 ID(쉼표로 이은 문자열). 없으면 itemIds(w:<topic>)로 만든다 */
export function parseQuestionIds(v: unknown): string[] {
  return typeof v === 'string' ? v.split(',').map((s) => s.trim()).filter(Boolean) : [];
}

export interface Excluded {
  topicId: string;
  title: string;
  reason: string;
}

/** 시작 입력 → 출제할 문제. 보류·규칙 없음 주제는 자동 출제하지 않고 excluded에 남긴다 */
export function resolveQuestions(input: Pick<ModeInitInput, 'itemIds' | 'options'>, calcOnly: boolean): { questions: WrittenQuestion[]; excluded: Excluded[] } {
  const explicit = parseQuestionIds(input.options.questionIds);
  let qs: WrittenQuestion[];
  if (explicit.length > 0) {
    qs = explicit.map((id) => getWrittenQuestion(id)).filter((q): q is WrittenQuestion => !!q);
  } else {
    const topicIds = (input.itemIds ?? []).map((id) => topicIdOfItem(id) ?? id);
    const topics = topicIds.length > 0 ? topicIds : calcOnly ? baseQuestions().filter((t) => t.kind === 'calculation').map((t) => t.topicId) : [];
    qs = topics.flatMap((t) => (calcOnly ? questionsOfTopic(t) : [baseQuestionOf(t)].filter((q): q is WrittenQuestion => !!q)));
  }
  if (calcOnly) qs = qs.filter((q) => q.kind === 'calculation');
  const seen = new Set<string>();
  const questions: WrittenQuestion[] = [];
  const excluded: Excluded[] = [];
  for (const q of qs) {
    if (seen.has(q.questionId)) continue; // 같은 문제를 두 번 내지 않는다
    seen.add(q.questionId);
    if (q.availability !== 'gradable') {
      excluded.push({ topicId: q.topicId, title: q.title, reason: q.holdReason ?? q.availability });
      continue;
    }
    questions.push(q);
  }
  return { questions, excluded };
}

// ── D~H 자유서술 · G 계산 ──────────────────────────────

export interface WriteState {
  questionIds: string[];
  pos: number;
  /** 문제 ID → 현재 답 */
  answers: Record<string, string>;
  excluded: Excluded[];
  rangeLabel: string;
  /** 설정에서 원한 문항 수와 가능한 수(부족 안내용) */
  requested: number | null;
  available: number | null;
}

export function writeInit(calcOnly: boolean) {
  return (input: ModeInitInput): WriteState => {
    const { questions, excluded } = resolveQuestions(input, calcOnly);
    const n = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : null);
    return {
      questionIds: questions.map((q) => q.questionId),
      pos: 0,
      answers: {},
      excluded,
      rangeLabel: typeof input.options.rangeLabel === 'string' ? input.options.rangeLabel : '',
      requested: n(input.options.requested),
      available: n(input.options.available),
    };
  };
}

export function questionsOf(st: { questionIds: string[] }): WrittenQuestion[] {
  return st.questionIds.map((id) => getWrittenQuestion(id)).filter((q): q is WrittenQuestion => !!q);
}

/** 연습(심화)에서 문항별 확인을 할 수 있는가. 실전·종합시험 안에서는 제출 전까지 판정을 보이지 않는다 */
export function canCheckEach(session: Pick<StudySession, 'difficulty' | 'examId'>, embedded?: boolean): boolean {
  return session.difficulty !== 'exam' && !session.examId && !embedded;
}

/**
 * 결과: 연습에서 확인한 문제는 첫 확인 답(다시 맞혀도 첫 오답 유지), 확인하지 않은 문제와 실전은 마지막 답.
 */
export function writeFinalize(session: StudySession<WriteState>): FinalizeOutput {
  const st = session.modeState;
  const rows: ResultRow[] = questionsOf(st).map((q) => {
    const first = firstAttempt(session as StudySession, q.questionId);
    const answer = first ? first.answer : (st.answers[q.questionId] ?? '');
    const g = gradeWrittenQuestion(q, answer, session.gradingMode);
    return writtenRow(q.questionId, q, g, { firstAttemptCorrect: first ? g.status === 'correct' : null });
  });
  return { rows, orderMatters: false, partial: rows.some((r) => r.status === 'unanswered'), gradingModeUsed: true };
}

// ── B 가리기 ──────────────────────────────────────────

export interface CoverWState {
  questionIds: string[];
  queue: string[];
  pos: number;
  revealed: boolean;
  phase: 'study' | 'summary';
  round: number;
  roundRatings: Record<string, 'remembered' | 'partial' | 'forgot'>;
  excluded: Excluded[];
}

export function coverWInit(input: ModeInitInput): CoverWState {
  // 가리기는 자기평가지만, 보류 주제를 "정답으로 외우게" 하지 않으려고 자동 출제와 같은 기준으로 뺀다
  const { questions, excluded } = resolveQuestions(input, false);
  const ids = questions.map((q) => q.questionId);
  return { questionIds: ids, queue: ids, pos: 0, revealed: false, phase: 'study', round: 1, roundRatings: {}, excluded };
}

export function coverWFinalize(session: StudySession<CoverWState>): FinalizeOutput {
  const rows = questionsOf(session.modeState).map((q) => writtenSelfRow(q, !!session.selfRatings[q.itemId]));
  return { rows, orderMatters: false, partial: rows.some((r) => r.status === 'unanswered'), gradingModeUsed: false };
}

// ── C 빈칸 ────────────────────────────────────────────

export interface BlankWState {
  questions: WrittenBlankQuestion[];
  skipped: Array<{ topicId: string; reason: string }>;
  pos: number;
  /** topicId → 빈칸 답 */
  answers: Record<string, string[]>;
}

export const blankWKey = (topicId: string) => `wblank:${topicId}`;

export function blankWInit(input: ModeInitInput): BlankWState {
  const explicit = parseQuestionIds(input.options.questionIds).map((id) => getWrittenQuestion(id)?.topicId).filter((t): t is string => !!t);
  const topicIds = explicit.length > 0 ? explicit : (input.itemIds ?? []).map((id) => topicIdOfItem(id) ?? id);
  const uniq = [...new Set(topicIds)];
  const { questions, skipped } = generateWrittenBlanks(uniq, input.difficulty, input.seed);
  return { questions, skipped, pos: 0, answers: {} };
}

export function encodeBlankAnswer(answers: readonly string[]): string {
  return JSON.stringify(answers);
}

export function decodeBlankAnswer(s: string): string[] {
  try {
    const v = JSON.parse(s) as unknown;
    return Array.isArray(v) ? v.map((x) => String(x ?? '')) : [];
  } catch {
    return [];
  }
}

/** 빈칸 한 문제 판정 → 결과 행(첫 확인 답 기준) */
export function blankRow(session: StudySession<BlankWState>, q: WrittenBlankQuestion): ResultRow {
  const key = blankWKey(q.topicId);
  const base = baseQuestionOf(q.topicId)!;
  const first = firstAttempt(session as StudySession, key);
  const answers = first ? decodeBlankAnswer(first.answer) : (session.modeState.answers[q.topicId] ?? []);
  const empty = answers.every((a) => !a.trim());
  const j = judgeWrittenBlanks(q, answers, session.gradingMode);
  const row = writtenRow(key, base, j.grade, { firstAttemptCorrect: first ? j.correctCount === q.spans.length : null });
  const status: ResultRow['status'] =
    j.grade.status === 'ungraded' ? 'ungraded' : empty ? 'unanswered' : j.correctCount === q.spans.length ? 'correct' : j.correctCount > 0 ? 'partial' : 'incorrect';
  const detail = q.spans.map((s, i) => `빈칸 ${i + 1}(${s.label}): ${j.perBlank[i] ? '맞음' : '틀림'} · 원문 "${s.answer}"${answers[i] ? ` · 답 "${answers[i]}"` : ''}`);
  return {
    ...row,
    status,
    userAnswer: answers.map((a, i) => `(${i + 1}) ${a}`).join(' / '),
    feedback: detail,
    errorTypes: status === 'correct' || status === 'unanswered' ? [] : row.errorTypes,
  };
}

export function blankWFinalize(session: StudySession<BlankWState>): FinalizeOutput {
  const rows = session.modeState.questions.map((q) => blankRow(session, q));
  return { rows, orderMatters: false, partial: rows.some((r) => r.status === 'unanswered'), gradingModeUsed: true };
}

/** 빈칸 연습 화면의 즉시 판정(첫 확인은 기록되어 결과에 쓰인다) */
export function lastBlankAnswer(session: StudySession<BlankWState>, topicId: string): string[] | null {
  const a = lastAttempt(session as StudySession, blankWKey(topicId));
  return a ? decodeBlankAnswer(a.answer) : null;
}

// ── A 원문 학습 ───────────────────────────────────────

export interface ReferenceWState {
  topicIds: string[];
}

export function referenceWInit(input: ModeInitInput): ReferenceWState {
  const ids = (input.itemIds ?? []).map((id) => topicIdOfItem(id) ?? id);
  // 원문 학습은 보류 주제도 보여 준다(보류 사유와 함께). 숨기지 않는다
  return { topicIds: ids.length > 0 ? ids : baseQuestions().map((t) => t.topicId) };
}
