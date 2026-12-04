import { getChecklistItem } from '../../repositories/database-repository';
import { PRACTICE_SCORE, SCORE_DISCLAIMER, type GradingResult, type SequenceResult } from '../grading';
import { domainOf, type ResultRow, type ResultStatus, type ResultSummary, type SelfRating, type StudyResult, type StudySession } from './types';

/**
 * 학습 결과 만들기. 점수를 부풀리지 않는다:
 * - 검토 필요(uncertain)·미채점(ungraded)·해당 없음은 정답으로 세지 않고 평가 행에서도 뺀다.
 * - 자기평가(B)는 자동 채점과 섞지 않는다(selfRatings에 따로).
 */

const NUMERIC_OUTCOME_LABEL: Record<string, string> = {
  unit_missing: '단위 없음',
  range_incomplete: '범위 일부만',
  wrong_value: '값 오류',
  wrong_unit: '단위 오류',
  misbound: '다른 대상의 값',
  unbound: '무엇의 값인지 불명',
  missing: '수치 없음',
};

function baseRow(itemId: string, key: string): Pick<ResultRow, 'key' | 'itemId' | 'number' | 'order' | 'originalText'> {
  const item = getChecklistItem(itemId);
  return { key, itemId, number: item?.number ?? '?', order: item?.order ?? 0, originalText: item?.originalText ?? '' };
}

/** 채점 엔진 결과 → 결과 행 */
export function rowFromGrade(
  key: string,
  itemId: string,
  grade: GradingResult,
  opts: { userPosition?: number | null; orderError?: boolean; reviewReason?: string | null; firstAttemptCorrect?: boolean | null } = {},
): ResultRow {
  const status: ResultStatus = grade.status;
  return {
    ...baseRow(itemId, key),
    userAnswer: grade.originalAnswer,
    userPosition: opts.userPosition ?? null,
    status,
    orderError: opts.orderError ?? false,
    matchedConcepts: grade.matchedConcepts.map((c) => c.label),
    missingConcepts: grade.missingConcepts.map((c) => c.label),
    incorrectConcepts: grade.incorrectConcepts.map((c) => c.label),
    numericErrors: grade.numericErrors.map(
      (e) => `${e.label}: 원문 ${e.expected}${e.found ? `, 답 ${e.found}` : ''} (${NUMERIC_OUTCOME_LABEL[e.outcome] ?? e.outcome})`,
    ),
    contradictions: grade.contradictionErrors.map((c) => `${c.label}${c.uncertain ? ' (불확실)' : ''}`),
    reviewReason: opts.reviewReason ?? (grade.uncertainReasons.length > 0 ? grade.uncertainReasons.join(' / ') : null),
    feedback: grade.feedback,
    judgedBy: 'auto',
    firstAttemptCorrect: opts.firstAttemptCorrect ?? null,
    ruleStatus: grade.ruleStatus,
  };
}

/** 보기 선택 판정 → 결과 행 */
export function rowFromChoice(
  key: string,
  itemId: string,
  answer: string,
  correct: boolean,
  opts: { firstAttemptCorrect?: boolean | null; userPosition?: number | null; orderError?: boolean } = {},
): ResultRow {
  return {
    ...baseRow(itemId, key),
    userAnswer: answer,
    userPosition: opts.userPosition ?? null,
    status: correct ? 'correct' : answer ? 'incorrect' : 'unanswered',
    orderError: opts.orderError ?? false,
    matchedConcepts: [],
    missingConcepts: [],
    incorrectConcepts: [],
    numericErrors: [],
    contradictions: [],
    reviewReason: null,
    feedback: [],
    judgedBy: 'choice',
    firstAttemptCorrect: opts.firstAttemptCorrect ?? null,
    ruleStatus: null,
  };
}

/** 자기평가 행. 자동 채점 상태가 아니므로 ungraded로 두고, 평가는 selfRatings에 따로 남긴다 */
export function rowFromSelfRating(itemId: string, rating: SelfRating | undefined): ResultRow {
  return {
    ...baseRow(itemId, itemId),
    userAnswer: '',
    userPosition: null,
    status: rating ? 'ungraded' : 'unanswered',
    orderError: false,
    matchedConcepts: [],
    missingConcepts: [],
    incorrectConcepts: [],
    numericErrors: [],
    contradictions: [],
    reviewReason: null,
    feedback: [],
    judgedBy: 'self',
    firstAttemptCorrect: null,
    ruleStatus: null,
  };
}

/** 전체 순서 채점 결과 → 결과 행(행별 위치, 순서 오류, 누락) */
export function rowsFromSequence(seq: SequenceResult): ResultRow[] {
  const lineOfSeg = new Map(seq.segments.map((s) => [s.segment.index, s.segment.lineIndex]));
  return seq.items.map((it) => {
    const pos = it.segmentIndexes.length > 0 ? (lineOfSeg.get(it.segmentIndexes[0]!) ?? null) : null;
    const userPosition = pos === null ? null : pos + 1;
    if (it.status === 'not_applicable' || it.status === 'missing' || !it.grade) {
      return {
        ...baseRow(it.itemId, it.itemId),
        userAnswer: '',
        userPosition: null,
        status: it.status === 'not_applicable' ? 'not_applicable' : 'missing',
        orderError: false,
        matchedConcepts: [],
        missingConcepts: [],
        incorrectConcepts: [],
        numericErrors: [],
        contradictions: [],
        reviewReason: null,
        feedback: it.status === 'missing' ? ['이 행에 해당하는 답을 찾지 못했습니다.'] : ['이 상황에서는 해당하지 않는 항목입니다.'],
        judgedBy: 'auto',
        firstAttemptCorrect: null,
        ruleStatus: null,
      } satisfies ResultRow;
    }
    return rowFromGrade(it.itemId, it.itemId, it.grade, {
      userPosition,
      orderError: it.status === 'out_of_order',
      reviewReason: it.requiresReview ? (it.reviewReason ?? '확인 필요') : null,
    });
  });
}

const EVALUATED: ResultStatus[] = ['correct', 'partial', 'incorrect', 'unanswered', 'missing'];

export function summarize(rows: readonly ResultRow[], opts: { orderMatters: boolean; duplicates?: number | null; extras?: number | null } = { orderMatters: false }): ResultSummary {
  const count = (s: ResultStatus) => rows.filter((r) => r.status === s).length;
  const evaluated = rows.filter((r) => EVALUATED.includes(r.status)).length;
  const correct = count('correct');
  const partial = count('partial');
  const placed = rows.filter((r) => r.userPosition !== null && r.status !== 'not_applicable');
  const orderErrors = rows.filter((r) => r.orderError).length;
  const firsts = rows.filter((r) => r.firstAttemptCorrect !== null);
  let practice = 0;
  let scored = 0;
  for (const r of rows) {
    const p = r.status === 'missing' ? 0 : PRACTICE_SCORE[r.status];
    if (p !== null && r.judgedBy !== 'self' && r.judgedBy !== 'peer') {
      practice += p;
      scored++;
    }
  }
  return {
    evaluated,
    correct,
    partial,
    incorrect: count('incorrect') + count('unanswered'),
    missing: count('missing'),
    orderErrors,
    review: rows.filter((r) => r.status === 'uncertain' || (r.reviewReason !== null && r.status !== 'correct')).length,
    ungraded: count('ungraded'),
    notApplicable: count('not_applicable'),
    actionAccuracy: evaluated === 0 ? null : (correct + partial * 0.5) / evaluated,
    orderAccuracy: opts.orderMatters && placed.length > 0 ? (placed.length - orderErrors) / placed.length : null,
    firstAttemptAccuracy: firsts.length === 0 ? null : firsts.filter((r) => r.firstAttemptCorrect).length / firsts.length,
    duplicates: opts.duplicates ?? null,
    extras: opts.extras ?? null,
    practiceScore: scored === 0 ? null : practice,
    maxPracticeScore: scored === 0 ? null : scored * 2,
  };
}

export function buildStudyResult(
  session: StudySession,
  rows: ResultRow[],
  opts: {
    orderMatters: boolean;
    now?: Date;
    timedOut?: boolean;
    partialSubmission?: boolean;
    sequence?: SequenceResult;
    id: string;
    gradingModeUsed: boolean;
    scenarioId?: string | null;
  },
): StudyResult {
  const now = opts.now ?? new Date();
  const seq = opts.sequence;
  const extraStatements = seq
    ? seq.segments.filter((s) => s.role === 'duplicate' || s.role === 'extra').map((s) => ({ text: s.segment.text, role: s.role as 'duplicate' | 'extra' }))
    : [];
  return {
    id: opts.id,
    sessionId: session.id,
    domain: domainOf(session),
    examId: session.examId ?? null,
    scenarioId: opts.scenarioId ?? null,
    skillId: session.skillId,
    mode: session.mode,
    difficulty: session.difficulty,
    gradingMode: opts.gradingModeUsed ? session.gradingMode : null,
    selectedItemIds: session.selectedItemIds,
    conditions: session.conditions,
    startedAt: session.startedAt,
    finishedAt: now.toISOString(),
    durationSec: Math.max(0, Math.round((now.getTime() - new Date(session.startedAt).getTime()) / 1000)),
    timedOut: opts.timedOut ?? false,
    partialSubmission: opts.partialSubmission ?? false,
    rows,
    summary: summarize(rows, {
      orderMatters: opts.orderMatters,
      duplicates: seq ? seq.summary.duplicates : null,
      extras: seq ? seq.summary.extras : null,
    }),
    selfRatings: { ...session.selfRatings },
    extraStatements,
    scoreDisclaimer: SCORE_DISCLAIMER,
    dataVersion: session.dataVersion,
    gradingRuleVersion: session.gradingRuleVersion,
  };
}

/**
 * 틀린 항목(다음 '이전 오답' 범위용): 오답·부분·누락(전체 순서에서 빠뜨림)·순서 오류.
 * 검토 필요·미채점은 넣지 않는다. 풀지 않고 넘긴 문제(미응답)도 틀린 것으로 보지 않는다.
 */
export function wrongItemIds(result: StudyResult): string[] {
  return result.rows
      .filter((r) => r.judgedBy !== 'self' && r.judgedBy !== 'peer' && (r.status === 'incorrect' || r.status === 'partial' || r.status === 'missing' || r.orderError))
    .map((r) => r.itemId);
}
