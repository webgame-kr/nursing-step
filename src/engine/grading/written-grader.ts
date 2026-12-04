import type { GradingMode, WrittenGradingRule } from '../../schemas/grading-rule.schema';
import { DataNotFoundError, getWrittenTopicById } from '../../repositories/database-repository';
import { DEFAULT_GRADING_MODE, gradeWithRule, ruleHasContent } from './checklist-grader';
import type { GradingContext } from './conditional-rules';
import { emptyResult } from './feedback-builder';
import { prepareAnswer } from './normalization';
import { extractQuantities, type Quantity } from './numeric-parser';
import { getWrittenRule } from './rule-store';
import { PRACTICE_SCORE, type GradingResult, type GradingStatus, type NumericError } from './types';
import { UNCERTAIN_SIMILARITY } from './score-calculator';

/**
 * 수기(필기) 시험 채점. 자료집 74~77쪽 학습 주제 기반 연습 문제이며 실제 수기 시험 문제가 아니다.
 * - short / descriptive / comparison / case: 개념·관계 규칙으로 채점(행동과 이유, 대상 연결 포함)
 * - list: 필수 개념 중 listPolicy.requiredCount개를 쓰면 정답. 순서 무관, 같은 개념을 여러 번 써도 한 번만 센다
 * - calculation: 공식 개념 + 문제에 주어진 조건으로 계산한 최종값
 * - 임상 안전 검토 보류 주제는 채점하지 않는다(ungraded)
 */

export interface CalculationInput {
  volumeMl: number;
  durationMinutes: number;
  /** 문제에 주어진 방울계수(gtt/mL). 모든 수액세트에 같은 값을 강제하지 않는다. */
  dropFactor: number;
}

export interface WrittenQuestionContext extends GradingContext {
  /** 계산 문제 조건. 없으면 자료집 계산 예시의 조건을 쓴다. */
  calculation?: CalculationInput;
}

function withStatus(r: GradingResult, status: GradingStatus, extraFeedback: string[] = []): GradingResult {
  return {
    ...r,
    status,
    practiceScore: PRACTICE_SCORE[status],
    requiresManualReview: status === 'uncertain',
    feedback: [...r.feedback.filter((f) => !f.startsWith('부분 정답') && !f.startsWith('자동 판단이')), ...extraFeedback],
  };
}

function gradeList(rule: WrittenGradingRule, r: GradingResult): GradingResult {
  const applicable = rule.requiredConcepts.filter((c) => !r.notApplicableConcepts.some((n) => n.id === c.id));
  const need = rule.listPolicy?.requiredCount === 'all' || !rule.listPolicy ? applicable.length : Math.min(rule.listPolicy.requiredCount, applicable.length);
  const got = applicable.filter((c) => r.matchedConcepts.some((m) => m.id === c.id)).length;
  const seriousError =
    r.contradictionErrors.some((c) => !c.uncertain && c.severity !== 'minor') ||
    r.numericErrors.some((n) => n.critical && ['wrong_value', 'wrong_unit', 'misbound'].includes(n.outcome)) ||
    r.relationshipErrors.some((e) => e.critical && e.outcome !== 'missing');
  const note = `나열 항목 ${got}/${need}개`;
  if (seriousError) return withStatus(r, 'incorrect', [note]);
  if (got >= need) return withStatus({ ...r, missingConcepts: got >= applicable.length ? [] : r.missingConcepts }, 'correct', [note]);
  if (got > 0) return withStatus(r, 'partial', [note, '부분 정답: 빠진 항목이 있습니다.']);
  if ((r.verbatimSimilarity ?? 0) >= UNCERTAIN_SIMILARITY) return withStatus(r, 'uncertain', [note, '자동 판단이 어려워 원문과 직접 비교해야 합니다.']);
  return withStatus(r, 'incorrect', [note]);
}

/** 자료집 공식: 분당 방울 수 = 전체 주입량 × 방울계수 ÷ 전체 주입 시간(분) */
export function dropsPerMinute(c: CalculationInput): number {
  return (c.volumeMl * c.dropFactor) / c.durationMinutes;
}

function acceptableResults(exact: number, rounding: NonNullable<WrittenGradingRule['calculation']>['rounding']): number[] {
  const oneDecimal = Math.round(exact * 10) / 10;
  switch (rounding) {
    case 'round':
      return [Math.round(exact)];
    case 'floor':
      return [Math.floor(exact)];
    case 'ceil':
      return [Math.ceil(exact)];
    case 'one_decimal':
      return [oneDecimal];
    case 'any':
      return [Math.floor(exact), Math.round(exact), Math.ceil(exact), oneDecimal, exact];
  }
}

function gradeCalculation(rule: WrittenGradingRule, r: GradingResult, input: CalculationInput, answer: string): GradingResult {
  const spec = rule.calculation!;
  const exact = dropsPerMinute(input);
  const accepted = acceptableResults(exact, spec.rounding);
  const qs = extractQuantities(prepareAnswer(answer));
  const errors: NumericError[] = [];
  const base = { critical: true, sourceExcerpt: spec.sourceExcerpt };

  // 다른 방울계수를 쓴 경우
  const wrongFactor = qs.find((q) => q.unit === 'gtt/ml' && Math.abs(q.min - input.dropFactor) > 1e-6);
  if (wrongFactor) errors.push({ ruleId: 'drop-factor', label: '방울계수', outcome: 'wrong_value', expected: `${input.dropFactor}gtt/ml`, found: wrongFactor.raw, ...base });

  // 최종값: gtt/min 수치 중 마지막, 없으면 마지막 단위 없는 숫자
  const rated = qs.filter((q) => q.unit === 'gtt/min');
  const unitless = qs.filter((q) => q.unit === null);
  const final: Quantity | undefined = rated[rated.length - 1] ?? unitless[unitless.length - 1];
  const expectedText = `${accepted.map((v) => Math.round(v * 10) / 10).filter((v, i, a) => a.indexOf(v) === i).join(' 또는 ')}gtt/min`;
  const valueOk = final !== undefined && accepted.some((v) => Math.abs(final.min - v) <= spec.tolerance + 1e-9);
  const otherRate = qs.find((q) => q.unit === 'ml/hr');

  let finalOutcome: NumericError['outcome'] | 'ok' = 'ok';
  if (!final) finalOutcome = otherRate ? 'wrong_unit' : 'missing';
  else if (!valueOk) finalOutcome = 'wrong_value';
  else if (final.unit === null) finalOutcome = 'unit_missing';
  if (finalOutcome === 'missing' && otherRate) finalOutcome = 'wrong_unit';
  if (finalOutcome !== 'ok') {
    errors.push({ ruleId: 'final-result', label: '분당 방울 수 최종값', outcome: finalOutcome, expected: expectedText, found: final?.raw ?? otherRate?.raw, ...base, critical: finalOutcome !== 'unit_missing' });
  }

  const formulaMissing = r.missingConcepts.filter((c) => spec.formulaConceptIds.includes(c.id));
  const feedback = [`계산 조건: ${input.volumeMl}mL, ${input.durationMinutes}분, 방울계수 ${input.dropFactor}gtt/mL → 계산값 ${Math.round(exact * 100) / 100}gtt/min`];
  if (otherRate && finalOutcome !== 'ok') feedback.push('시간당 주입량(mL/hr)과 분당 방울 수(gtt/min)를 구분하세요.');

  let status: GradingStatus;
  if (errors.some((e) => e.critical) || r.contradictionErrors.some((c) => !c.uncertain && c.severity !== 'minor')) status = 'incorrect';
  else if (r.mode === 'concept') status = 'correct';
  else status = formulaMissing.length > 0 || finalOutcome === 'unit_missing' ? 'partial' : 'correct';

  return withStatus({ ...r, numericErrors: [...r.numericErrors, ...errors] }, status, feedback);
}

export function gradeWrittenAnswer(
  topicId: string,
  answer: string,
  mode: GradingMode = DEFAULT_GRADING_MODE,
  questionContext: WrittenQuestionContext = {},
): GradingResult {
  const topic = getWrittenTopicById(topicId);
  if (!topic) throw new DataNotFoundError('written topic', topicId);
  const rule = getWrittenRule(topicId);
  if (topic.gradingStatus === 'hold_for_clinical_review' || rule?.status === 'clinical_hold') {
    return emptyResult('written', topicId, mode, answer, topic.originalText, 'ungraded', rule ?? null, '임상 안전 검토 보류 주제입니다. 자동 채점·정답 학습에 쓰지 않습니다.');
  }
  if (!rule || !ruleHasContent(rule)) {
    return emptyResult('written', topicId, mode, answer, topic.originalText, 'ungraded', rule ?? null, '채점 규칙이 아직 없습니다.');
  }
  if (answer.trim() === '') return emptyResult('written', topicId, mode, answer, topic.originalText, 'unanswered', rule, '답안을 쓰지 않았습니다.');

  const r = gradeWithRule('written', topicId, rule, topic.originalText, answer, mode, questionContext);
  if (rule.questionKind === 'list') return gradeList(rule, r);
  if (rule.questionKind === 'calculation') {
    const ex = topic.calculationExample;
    const input = questionContext.calculation ?? (ex ? { volumeMl: ex.volumeMl, durationMinutes: ex.durationMinutes, dropFactor: ex.dropFactorGttPerMl } : undefined);
    if (!input) return emptyResult('written', topicId, mode, answer, topic.originalText, 'ungraded', rule, '계산 조건이 없어 채점할 수 없습니다.');
    return gradeCalculation(rule, r, input, answer);
  }
  return r;
}

/** 자료집 계산 예시의 인쇄값이 공식 계산값과 맞는지(다르면 원문을 고치지 않고 검토 대상으로 기록) */
export function checkCalculationExample(topicId: string): { exact: number; printed: number; consistent: boolean } | null {
  const ex = getWrittenTopicById(topicId)?.calculationExample;
  if (!ex) return null;
  const exact = dropsPerMinute({ volumeMl: ex.volumeMl, durationMinutes: ex.durationMinutes, dropFactor: ex.dropFactorGttPerMl });
  return { exact, printed: ex.printedResultGttPerMin, consistent: Math.abs(exact - ex.printedResultGttPerMin) <= 0.05 };
}
