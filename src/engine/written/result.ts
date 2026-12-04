import { gradeWrittenAnswer, type GradingResult } from '../grading';
import { rowFromGrade } from '../learning/result-builder';
import type { ErrorType, ResultRow } from '../learning/types';
import type { GradingMode } from '../../schemas/grading-rule.schema';
import { getWrittenTopicById } from '../../repositories/database-repository';
import { topicOrderOf, type WrittenQuestion } from './question-bank';

/**
 * 수기 문제 채점과 결과 행 만들기. 채점은 STEP 2 gradeWrittenAnswer만 쓴다(React 안에 채점 로직 없음).
 * - 계산 문제는 문제의 조건(전체 주입량·시간·방울계수)을 넘긴다. 사용자 수식을 실행하지 않는다(eval 없음).
 * - "최종값만" 문제는 concept 모드로 채점해 계산 과정 누락을 감점하지 않는다(수치·단위는 그대로 엄격).
 */

export function gradeWrittenQuestion(q: WrittenQuestion, answer: string, mode: GradingMode): GradingResult {
  if (q.calculation) {
    const effective: GradingMode = q.calculation.finalOnly ? 'concept' : mode;
    return gradeWrittenAnswer(q.topicId, answer, effective, {
      calculation: { volumeMl: q.calculation.volumeMl, durationMinutes: q.calculation.durationMinutes, dropFactor: q.calculation.dropFactor },
    });
  }
  return gradeWrittenAnswer(q.topicId, answer, mode);
}

function firstNumber(s: string | undefined): number | null {
  if (!s) return null;
  const m = /\d+(?:\.\d+)?/.exec(s.replace(/,/g, ''));
  return m ? Number(m[0]) : null;
}

/** §50 수기 오류 분류. 검토 필요·미채점·안전 보류는 확정 오답 코드와 따로 둔다 */
export function classifyWrittenErrors(q: WrittenQuestion, g: GradingResult): ErrorType[] {
  const out = new Set<ErrorType>();
  if (g.status === 'ungraded') {
    out.add(q.availability === 'clinical_hold' ? 'clinical_hold' : 'rule_missing');
    return [...out];
  }
  if (g.status === 'uncertain' || g.requiresManualReview) out.add('review_uncertain');
  if (g.status === 'correct' || g.status === 'unanswered' || g.status === 'not_applicable') return [...out];
  const formulaIds = new Set(q.kind === 'calculation' ? ['total-volume', 'drop-factor', 'time-minutes'] : []);
  for (const c of g.missingConcepts) {
    if (formulaIds.has(c.id)) out.add('w_formula');
    else if (c.label.startsWith('이유')) out.add('w_reason_missing');
    else if (q.kind === 'list') out.add('w_list_missing');
    else out.add('w_concept_missing');
  }
  for (const e of g.numericErrors) {
    if (q.calculation && e.ruleId === 'final-result') {
      const found = firstNumber(e.found);
      const perHour = (q.calculation.volumeMl * q.calculation.dropFactor) / q.calculation.hours;
      if (found !== null && Math.abs(found - perHour) <= 0.5) out.add('w_unit_conversion');
      else out.add('w_calc_result');
    } else if (q.calculation && e.ruleId === 'drop-factor') out.add('w_calc_result');
    else out.add('w_numeric');
  }
  if (g.relationshipErrors.length > 0) out.add(q.kind === 'comparison' ? 'w_comparison' : 'w_detail_wrong');
  for (const c of g.contradictionErrors) {
    if (c.uncertain) continue;
    out.add(q.kind === 'comparison' ? 'w_comparison' : 'w_detail_wrong');
  }
  if (g.incorrectConcepts.length > 0) out.add(q.kind === 'comparison' ? 'w_comparison' : 'w_detail_wrong');
  if (out.size === 0 && (g.status === 'incorrect' || g.status === 'partial')) out.add('w_concept_missing');
  return [...out];
}

/** 문제 하나의 결과 행. itemId = w:<topicId>, questionId = 문제 ID */
export function writtenRow(
  key: string,
  q: WrittenQuestion,
  g: GradingResult,
  opts: { firstAttemptCorrect?: boolean | null } = {},
): ResultRow {
  const topic = getWrittenTopicById(q.topicId);
  const base = rowFromGrade(key, q.itemId, g, { firstAttemptCorrect: opts.firstAttemptCorrect ?? null });
  const relationship = g.relationshipErrors.map((e) => `대상·조건 연결 오류: ${e.label}${e.detail ? ` (${e.detail})` : ''}`);
  return {
    ...base,
    questionId: q.questionId,
    sourceRef: q.sourceRef,
    number: q.title,
    order: topicOrderOf(q.topicId) * 10 + (q.isVariant ? q.sourceOrder % 10 : 0),
    originalText: topic?.originalText ?? '',
    contradictions: [...base.contradictions, ...relationship],
    reviewReason:
      g.status === 'ungraded' ? (q.holdReason ?? g.feedback[0] ?? '채점하지 않음') : base.reviewReason,
    errorTypes: classifyWrittenErrors(q, g),
  };
}

/** 자기평가 행(B 가리기). 자동 채점과 섞지 않는다 */
export function writtenSelfRow(q: WrittenQuestion, rated: boolean): ResultRow {
  const topic = getWrittenTopicById(q.topicId);
  return {
    key: q.questionId,
    itemId: q.itemId,
    questionId: q.questionId,
    sourceRef: q.sourceRef,
    number: q.title,
    order: topicOrderOf(q.topicId) * 10,
    originalText: topic?.originalText ?? '',
    userAnswer: '',
    userPosition: null,
    status: rated ? 'ungraded' : 'unanswered',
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
    errorTypes: [],
  };
}
