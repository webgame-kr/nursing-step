import { gradeEMRCase, gradeEMRRecall, type GradingResult } from '../grading';
import type { GradingMode } from '../../schemas/grading-rule.schema';
import type { ErrorType, ResultRow, ResultStatus, SelfRating } from '../learning/types';
import type { EMRScenario } from '../../data/emr-scenarios/schema';
import { emrItemId, emrSourceRef, getEMRFields, type EMRFieldInfo } from './fields';
import { isScenarioGradable, performedActionsOf, toEngineScenario } from './scenarios';

/**
 * EMR 결과 행 만들기(React 밖). 기록 요소 하나가 행 하나다.
 * - 기록 항목 암기(recall) 오류는 emr_field_missing만 쓴다.
 * - 사례 기반 기록(case) 오류는 누락 / 실제 기록값 오류(약물·경로·용량·부위·시간) / 조건부 / 확인되지 않은 기록으로 나눈다.
 * - 항목 이름만 쓰고 실제 값이 없으면 기록한 것으로 보지 않는다(누락, 점수 없음).
 * 행의 userAnswer에는 사용자가 쓴 기록 전체를 그대로 넣는다(결과 화면·오답노트의 "사용자 원본 답안").
 */

/** 사례 기록값 오류의 세부 분류(fieldId 기준) */
const VALUE_ERROR_BY_FIELD: Record<string, ErrorType> = {
  drug: 'emr_drug_wrong',
  'blood-product': 'emr_drug_wrong',
  route: 'emr_route_wrong',
  dose: 'emr_dose_wrong',
  'insulin-dose': 'emr_dose_wrong',
  volume: 'emr_dose_wrong',
  'injection-site': 'emr_site_wrong',
  time: 'emr_time_wrong',
  'start-time': 'emr_time_wrong',
};

function blankRow(f: EMRFieldInfo, order: number, answer: string): ResultRow {
  return {
    key: f.itemId,
    itemId: f.itemId,
    number: f.label,
    order,
    originalText: f.label,
    sourceRef: emrSourceRef(f.skillId),
    userAnswer: answer,
    userPosition: null,
    status: 'ungraded',
    orderError: false,
    matchedConcepts: [],
    missingConcepts: [],
    incorrectConcepts: [],
    numericErrors: [],
    contradictions: [],
    reviewReason: null,
    feedback: [],
    judgedBy: 'auto',
    firstAttemptCorrect: null,
    ruleStatus: null,
    errorTypes: [],
  };
}

/** 엔진이 항목별 결과를 내지 않은 경우(빈 답안·규칙 없음) */
function wholeAnswerRows(skillId: string, grade: GradingResult, answer: string): ResultRow[] {
  const status: ResultStatus = grade.status === 'unanswered' ? 'unanswered' : 'ungraded';
  return getEMRFields(skillId).map((f, i) => ({
    ...blankRow(f, i + 1, answer),
    status,
    feedback: grade.feedback,
    ruleStatus: grade.ruleStatus,
    errorTypes: status === 'ungraded' ? (['rule_missing'] as ErrorType[]) : [],
  }));
}

/** C. 무힌트 기록 항목 쓰기 → 행 */
export function emrRecallRows(skillId: string, answer: string, mode: GradingMode): { grade: GradingResult; rows: ResultRow[] } {
  const grade = gradeEMRRecall(skillId, answer, mode);
  const results = grade.fieldResults;
  if (!results || results.length === 0) return { grade, rows: wholeAnswerRows(skillId, grade, answer) };
  const rows = getEMRFields(skillId).map((f, i) => {
    const r = results.find((x) => x.fieldId === f.fieldId);
    const base = { ...blankRow(f, i + 1, answer), ruleStatus: grade.ruleStatus };
    if (!r) return base;
    if (r.outcome === 'ok') return { ...base, status: 'correct' as const, matchedConcepts: [`기록: ${r.found ?? f.label}`], feedback: ['기록 항목을 썼습니다.'] };
    if (r.outcome === 'not_applicable')
      return { ...base, status: 'not_applicable' as const, feedback: ['개념 중심 채점에서는 조건부 항목을 필수로 보지 않습니다.'] };
    return {
      ...base,
      status: 'missing' as const,
      missingConcepts: [f.label],
      feedback: [`빠진 기록 항목: ${f.label}${f.conditional ? '(조건부 — 항목 암기 시험에서는 포함)' : ''}`],
      errorTypes: ['emr_field_missing'] as ErrorType[],
    };
  });
  return { grade, rows };
}

/** D. 사례 기반 EMR 작성 → 행 */
export function emrCaseRows(scenario: EMRScenario, answer: string, mode: GradingMode): { grade: GradingResult | null; rows: ResultRow[] } {
  const skillId = scenario.skillId;
  const fields = getEMRFields(skillId);
  const expectedOf = (fieldId: string) => scenario.expectedRecordValues[fieldId]?.display;

  if (!isScenarioGradable(scenario)) {
    // 검토 전 사례: 자동 채점하지 않는다. 사례 값만 참고로 보인다.
    const rows = fields.map((f, i) => {
      const applies = !f.conditionKey || scenario.applicableConditions[f.conditionKey] === true;
      const exp = expectedOf(f.fieldId);
      return {
        ...blankRow(f, i + 1, answer),
        status: (answer.trim() === '' ? 'unanswered' : applies ? 'ungraded' : 'not_applicable') as ResultStatus,
        reviewReason: '자료 확인 필요 사례라 자동 채점하지 않았습니다.',
        feedback: exp ? [`사례 값(참고): ${exp}`] : [],
        ruleStatus: scenario.reviewStatus,
      };
    });
    return { grade: null, rows };
  }

  const grade = gradeEMRCase(skillId, toEngineScenario(scenario), performedActionsOf(scenario), answer, mode);
  const results = grade.fieldResults;
  if (!results || results.length === 0) return { grade, rows: wholeAnswerRows(skillId, grade, answer) };

  const rows: ResultRow[] = fields.map((f, i) => {
    const r = results.find((x) => x.fieldId === f.fieldId);
    const base = { ...blankRow(f, i + 1, answer), ruleStatus: grade.ruleStatus };
    if (!r) return base;
    const exp = r.expected ?? expectedOf(f.fieldId);
    const expText = exp ? `사례 값: ${exp}` : null;
    switch (r.outcome) {
      case 'ok':
        return { ...base, status: 'correct', matchedConcepts: [r.found ? `기록: ${r.found}` : f.label], feedback: expText ? [expText] : [] };
      case 'not_applicable':
        return { ...base, status: 'not_applicable', feedback: ['이 사례에는 해당하지 않는 조건부 기록입니다.'] };
      case 'missing':
        return {
          ...base,
          status: 'missing',
          missingConcepts: [f.label],
          feedback: [`기록 누락${exp ? ` (사례 값 ${exp})` : ''}`],
          errorTypes: (f.conditional ? ['emr_field_missing', 'emr_conditional'] : ['emr_field_missing']) as ErrorType[],
        };
      case 'label_only':
        return {
          ...base,
          status: 'missing',
          missingConcepts: [f.label],
          feedback: [`항목 이름만 있고 실제 기록값이 없습니다${exp ? ` (사례 값 ${exp})` : ''}. 기록한 것으로 보지 않습니다.`],
          errorTypes: ['emr_field_missing'],
        };
      case 'unit_missing':
        return {
          ...base,
          status: 'partial',
          numericErrors: [`${f.label}: 단위 없음${exp ? ` (사례 ${exp})` : ''}`],
          feedback: ['값은 맞지만 단위가 없습니다.'],
          errorTypes: ['emr_value_wrong', ...(VALUE_ERROR_BY_FIELD[f.fieldId] ? [VALUE_ERROR_BY_FIELD[f.fieldId]!] : [])],
        };
      case 'mismatch':
      case 'wrong_unit':
        return {
          ...base,
          status: 'incorrect',
          incorrectConcepts: [`${f.label}: ${r.found ?? '다른 값'}`],
          numericErrors: f.valueKind === 'quantity' ? [`${f.label}: 사례 ${exp ?? ''}, 기록 ${r.found ?? ''}${r.outcome === 'wrong_unit' ? ' (단위 오류)' : ''}`] : [],
          feedback: [`실제 기록값 오류: 사례 ${exp ?? ''}, 기록 ${r.found ?? ''}`],
          errorTypes: ['emr_value_wrong', ...(VALUE_ERROR_BY_FIELD[f.fieldId] ? [VALUE_ERROR_BY_FIELD[f.fieldId]!] : [])],
        };
      case 'not_applicable_recorded':
        return {
          ...base,
          status: 'incorrect',
          incorrectConcepts: [f.label],
          feedback: ['이 사례에 해당하지 않는 조건부 기록을 썼습니다(예: 실제로 투약했는데 투약 못한 이유를 기록).'],
          errorTypes: ['emr_conditional'],
        };
      case 'uncertain':
        return { ...base, status: 'uncertain', reviewReason: `${f.label}: 자동 판단 불확실`, feedback: expText ? [expText] : [], errorTypes: ['review_uncertain'] };
    }
  });

  // 확인되지 않은 반응·하지 않은 행동을 기록함 → 별도 행(잘못 추가된 내용)
  grade.contradictionErrors.forEach((c, k) => {
    const id = emrItemId(skillId, `unconfirmed-${c.ruleId.replace(/[^a-z0-9가-힣-]/gi, '-')}`);
    rows.push({
      ...blankRow({ itemId: id, skillId, fieldId: id, label: '잘못 추가된 기록', aliases: [], conditional: false, conditionKey: null, valueKind: 'text' }, fields.length + k + 1, answer),
      key: `${id}#${k}`,
      originalText: c.label,
      status: 'incorrect',
      contradictions: [c.label],
      incorrectConcepts: [c.matchedText ?? c.label],
      feedback: [`${c.label}${c.matchedText ? ` — 기록: "${c.matchedText}"` : ''}`],
      ruleStatus: grade.ruleStatus,
      errorTypes: ['emr_unconfirmed'],
    });
  });
  return { grade, rows };
}

/** B. 가리기 암기 자기평가 → 행(자동 채점과 섞지 않는다) */
export function emrSelfRatingRows(skillId: string, ratings: Record<string, SelfRating>): ResultRow[] {
  return getEMRFields(skillId).map((f, i) => ({
    ...blankRow(f, i + 1, ''),
    status: (ratings[f.itemId] ? 'ungraded' : 'unanswered') as ResultStatus,
    judgedBy: 'self' as const,
    feedback: ratings[f.itemId] ? [] : ['자기평가 안 함'],
  }));
}
