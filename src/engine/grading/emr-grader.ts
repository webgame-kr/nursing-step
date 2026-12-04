import type { EMRFieldGrading, GradingMode } from '../../schemas/grading-rule.schema';
import { DataNotFoundError, getEMRDefinition, getSkillById } from '../../repositories/database-repository';
import type { EMRDefinition } from '../../types';
import { findAny } from './alias-matcher';
import { DEFAULT_GRADING_MODE } from './checklist-grader';
import { emptyResult } from './feedback-builder';
import { prepareAnswer, type PreparedAnswer } from './normalization';
import { extractQuantities } from './numeric-parser';
import { checkNumeric } from './numeric-validator';
import { detectNegation } from './negation-detector';
import { aliasRegistry, getEMRRule } from './rule-store';
import { PRACTICE_SCORE, type ConceptRef, type EMRFieldOutcome, type EMRFieldResult, type GradingResult, type GradingStatus } from './types';
import { similarity } from './verbatim';

/**
 * EMR 채점.
 * A. 기록 항목 암기(gradeEMRRecall): 실습별 EMR 정의의 항목 이름을 순서와 무관하게 모두 썼는지.
 *    실습마다 항목이 다르므로 공통 목록으로 합치지 않는다.
 * B. 사례 기반 기록(gradeEMRCase): 가상 사례의 실제 값(약명·용량·경로·시간·부위·결과·반응·서명 등)이 기록에 맞게 들어갔는지.
 *    "주사 부위"처럼 항목 이름만 쓰고 실제 값이 없으면 완전 정답이 아니다. 반대로 항목 이름을 안 써도 값이 맞으면 인정한다.
 * 기록할 항목 목록·개수는 시험 전에 보여주지 않는다(getEMRExamView).
 */

/** 사례의 기대 값 */
export type EMRCaseValue =
  | { kind: 'text'; display: string; expressions: string[]; conflicting?: string[] }
  | { kind: 'quantity'; display: string; value: number; unit: string; contextExpressions?: string[] }
  | { kind: 'time'; display: string; hour: number; minute: number }
  | { kind: 'signature'; display: string; expressions: string[] }
  | { kind: 'presence'; display: string; expressions: string[] };

export interface EMRCaseScenario {
  id: string;
  /** 가상 사례 설명(실제 환자 아님) */
  description: string;
  fictional: true;
  skillId: string;
  /** prn_medication, medication_not_given, glucose_measured 등 */
  conditions: Record<string, boolean>;
  /** fieldId → 기대 값 */
  values: Record<string, EMRCaseValue>;
  /** 사례에서 관찰되지 않은 반응(기록하면 '확인되지 않은 반응') */
  unconfirmedReactions?: Array<{ label: string; expressions: string[] }>;
}

/** 사례에서 실제로 한 행동과 하지 않은 행동. 하지 않은 행동을 기록하면 오류 */
export interface PerformedAction {
  key: string;
  label: string;
  expressions: string[];
  performed: boolean;
}

function fieldExpressions(def: EMRDefinition, f: EMRFieldGrading): string[] {
  const src = def.fieldRules.find((r) => r.label === f.sourceLabel);
  return [f.sourceLabel, ...(src?.aliases ?? []), ...f.extraExpressions];
}

function hasAny(p: PreparedAnswer, exprs: string[]): string | null {
  const h = findAny(p.compact, exprs, aliasRegistry);
  return h[0]?.text ?? null;
}

function setup(skillId: string) {
  if (!getSkillById(skillId)) throw new DataNotFoundError('skill', skillId);
  const def = getEMRDefinition(skillId);
  const rule = getEMRRule(skillId);
  return { def, rule };
}

function refOf(f: EMRFieldResult): ConceptRef {
  return { id: f.fieldId, label: f.label, sourceExcerpt: f.label, critical: !f.conditional, matchedText: f.found };
}

function assemble(
  kind: 'emr_recall' | 'emr_case',
  skillId: string,
  mode: GradingMode,
  p: PreparedAnswer,
  reference: string,
  fields: EMRFieldResult[],
  status: GradingStatus,
  version: string,
  ruleStatus: GradingResult['ruleStatus'],
  feedback: string[],
  extras: { contradictions?: GradingResult['contradictionErrors']; numeric?: GradingResult['numericErrors'] } = {},
): GradingResult {
  return {
    kind,
    itemId: skillId,
    status,
    mode,
    originalAnswer: p.original,
    normalizedAnswer: p.normalized,
    referenceAnswer: reference,
    matchedConcepts: fields.filter((f) => f.outcome === 'ok').map(refOf),
    missingConcepts: fields.filter((f) => f.outcome === 'missing' || f.outcome === 'label_only' || f.outcome === 'unit_missing').map(refOf),
    incorrectConcepts: fields.filter((f) => f.outcome === 'mismatch' || f.outcome === 'wrong_unit' || f.outcome === 'not_applicable_recorded').map(refOf),
    notApplicableConcepts: fields.filter((f) => f.outcome === 'not_applicable').map(refOf),
    numericErrors: extras.numeric ?? [],
    contradictionErrors: extras.contradictions ?? [],
    relationshipErrors: [],
    extraStatements: [],
    uncertainReasons: fields.filter((f) => f.outcome === 'uncertain').map((f) => `${f.label}: 판단 불확실`),
    feedback,
    practiceScore: PRACTICE_SCORE[status],
    maxPracticeScore: 2,
    requiresManualReview: status === 'uncertain',
    conceptCoverage: fields.length === 0 ? null : fields.filter((f) => f.outcome === 'ok').length / Math.max(1, fields.filter((f) => f.outcome !== 'not_applicable').length),
    verbatimSimilarity: similarity(p.original, reference),
    gradingRuleVersion: version,
    ruleStatus,
    scoreDisclaimer: '웹 학습용 연습 점수입니다. 학교 공식 채점 기준이 아닙니다.',
    fieldResults: fields,
  };
}

/**
 * A. EMR 기록 항목 암기.
 * concept 모드: 조건부가 아닌 항목만 필수. strict·near_verbatim: 조건부 항목(필요시 등)까지 원문 목록 전체.
 * 모두 쓰면 정답, 하나 이상 쓰면 부분 정답, 하나도 없으면 오답.
 */
export function gradeEMRRecall(skillId: string, answer: string, mode: GradingMode = DEFAULT_GRADING_MODE): GradingResult {
  const { def, rule } = setup(skillId);
  const reference = def.fields.join(', ');
  if (!rule) return emptyResult('emr_recall', skillId, mode, answer, reference, 'ungraded', null, 'EMR 채점 규칙이 아직 없습니다.');
  if (answer.trim() === '') return emptyResult('emr_recall', skillId, mode, answer, reference, 'unanswered', rule, '답안을 쓰지 않았습니다.');
  const p = prepareAnswer(answer);
  const fields: EMRFieldResult[] = rule.fields.map((f) => {
    const found = hasAny(p, fieldExpressions(def, f));
    const conditional = f.conditionKey !== undefined;
    return { fieldId: f.fieldId, label: f.sourceLabel, conditional, outcome: found ? 'ok' : 'missing', found: found ?? undefined };
  });
  const required = fields.filter((f) => mode !== 'concept' || !f.conditional);
  const got = required.filter((f) => f.outcome === 'ok').length;
  const status: GradingStatus = got === required.length ? 'correct' : got > 0 ? 'partial' : 'incorrect';
  // concept 모드에서 쓰지 않은 조건부 항목은 누락으로 세지 않는다
  const shown = mode === 'concept' ? fields.map((f) => (f.conditional && f.outcome === 'missing' ? { ...f, outcome: 'not_applicable' as const } : f)) : fields;
  const feedback = [`기록 항목 ${got}/${required.length}개`];
  const miss = shown.filter((f) => f.outcome === 'missing');
  if (miss.length > 0) feedback.push(`빠진 항목: ${miss.map((f) => f.label + (f.conditional ? '(조건부)' : '')).join(', ')}`);
  feedback.push('항목 순서는 채점하지 않습니다(원문이 순서를 요구하지 않음).');
  return assemble('emr_recall', skillId, mode, p, reference, shown, status, rule.version, rule.status, feedback);
}

const TIME_RE = /(오전|오후|am|pm)?\s*(\d{1,2})\s*(?::\s*(\d{2})|시\s*(?:(\d{1,2})\s*분|반)?)/g;

function parseTimes(p: PreparedAnswer): Array<{ hour: number; minute: number; raw: string }> {
  const out: Array<{ hour: number; minute: number; raw: string }> = [];
  for (const m of p.normalized.matchAll(TIME_RE)) {
    const [raw, ampm, h, mm1, mm2] = m;
    let hour = Number(h);
    const minute = mm1 !== undefined ? Number(mm1) : mm2 !== undefined ? Number(mm2) : raw.includes('반') ? 30 : 0;
    if ((ampm === '오후' || ampm === 'pm') && hour < 12) hour += 12;
    if (hour > 23 || minute > 59) continue;
    out.push({ hour, minute, raw: raw.trim() });
  }
  return out;
}

/**
 * B. 사례 기반 EMR 작성.
 * 오답: 사례와 다른 값, 단위 오류, 하지 않은 행동 기록, 확인되지 않은 반응 기록
 * 부분 정답: 누락, 항목 이름만 씀, 단위 생략, 해당 없는 조건부 항목 기록
 */
export function gradeEMRCase(
  skillId: string,
  scenario: EMRCaseScenario,
  performedActions: readonly PerformedAction[],
  answer: string,
  mode: GradingMode = DEFAULT_GRADING_MODE,
): GradingResult {
  const { def, rule } = setup(skillId);
  const reference = Object.entries(scenario.values)
    .map(([k, v]) => `${rule?.fields.find((f) => f.fieldId === k)?.sourceLabel ?? k}: ${v.display}`)
    .join(' / ');
  if (!rule) return emptyResult('emr_case', skillId, mode, answer, reference, 'ungraded', null, 'EMR 채점 규칙이 아직 없습니다.');
  if (answer.trim() === '') return emptyResult('emr_case', skillId, mode, answer, reference, 'unanswered', rule, '기록을 쓰지 않았습니다.');
  const p = prepareAnswer(answer);
  const qs = extractQuantities(p);
  const times = parseTimes(p);
  const numericErrors: GradingResult['numericErrors'] = [];

  const fields: EMRFieldResult[] = rule.fields.map((f) => {
    const conditional = f.conditionKey !== undefined;
    const base = { fieldId: f.fieldId, label: f.sourceLabel, conditional };
    const labelHit = hasAny(p, fieldExpressions(def, f));
    const applies = !f.conditionKey || scenario.conditions[f.conditionKey] === true;
    const expected = scenario.values[f.fieldId];
    if (!applies) {
      // 해당 없는 조건부 항목을 실제 내용으로 기록했으면 표시(항목 이름 언급만으로는 판단하지 않음)
      return { ...base, outcome: labelHit && f.conditionKey === 'medication_not_given' ? 'not_applicable_recorded' : 'not_applicable', found: labelHit ?? undefined };
    }
    if (!expected) return { ...base, outcome: labelHit ? 'ok' : 'missing', found: labelHit ?? undefined };
    const exp = expected.display;
    switch (expected.kind) {
      case 'text':
      case 'signature':
      case 'presence': {
        const hit = hasAny(p, expected.expressions);
        if (hit) return { ...base, outcome: 'ok', expected: exp, found: hit };
        const wrong = expected.kind === 'text' && expected.conflicting ? hasAny(p, expected.conflicting) : null;
        if (wrong) return { ...base, outcome: 'mismatch', expected: exp, found: wrong };
        return { ...base, outcome: labelHit ? 'label_only' : 'missing', expected: exp, found: labelHit ?? undefined };
      }
      case 'quantity': {
        const ctx = expected.contextExpressions ?? fieldExpressions(def, f);
        const check = checkNumeric(
          p,
          { id: f.fieldId, label: f.sourceLabel, kind: 'exact', value: expected.value, unit: expected.unit, contextExpressions: ctx, critical: true, sourceExcerpt: f.sourceLabel },
          qs,
          aliasRegistry,
        );
        const map: Record<string, EMRFieldOutcome> = {
          ok: 'ok',
          unit_missing: 'unit_missing',
          wrong_value: 'mismatch',
          wrong_unit: 'wrong_unit',
          misbound: 'mismatch',
          range_incomplete: 'mismatch',
          unbound: 'uncertain',
          missing: labelHit ? 'label_only' : 'missing',
          not_applicable: 'not_applicable',
        };
        const outcome = map[check.outcome] ?? 'missing';
        if (outcome === 'mismatch' || outcome === 'wrong_unit' || outcome === 'unit_missing') {
          numericErrors.push({ ruleId: f.fieldId, label: f.sourceLabel, outcome: check.outcome as 'wrong_value', expected: exp, found: check.found, critical: true, sourceExcerpt: f.sourceLabel });
        }
        return { ...base, outcome, expected: exp, found: check.found };
      }
      case 'time': {
        if (times.some((t) => t.hour === expected.hour && t.minute === expected.minute)) return { ...base, outcome: 'ok', expected: exp };
        if (times.length > 0) return { ...base, outcome: 'mismatch', expected: exp, found: times.map((t) => t.raw).join(', ') };
        return { ...base, outcome: labelHit ? 'label_only' : 'missing', expected: exp };
      }
    }
  });

  const contradictions: GradingResult['contradictionErrors'] = [];
  for (const a of performedActions) {
    if (a.performed) continue;
    for (const h of findAny(p.compact, a.expressions, aliasRegistry)) {
      if (detectNegation(p, h.start, h.end).polarity === 'affirmative') {
        contradictions.push({ ruleId: `unperformed:${a.key}`, label: `시행하지 않은 행동을 기록: ${a.label}`, severity: 'critical', matchedText: h.text, sourceExcerpt: a.label, uncertain: false });
        break;
      }
    }
  }
  for (const r of scenario.unconfirmedReactions ?? []) {
    for (const h of findAny(p.compact, r.expressions, aliasRegistry)) {
      const neg = detectNegation(p, h.start, h.end);
      if (neg.polarity === 'affirmative') {
        contradictions.push({ ruleId: `unconfirmed:${r.label}`, label: `확인되지 않은 반응을 기록: ${r.label}`, severity: 'major', matchedText: h.text, sourceExcerpt: r.label, uncertain: false });
        break;
      }
    }
  }

  const bad = fields.some((f) => f.outcome === 'mismatch' || f.outcome === 'wrong_unit') || contradictions.length > 0;
  const incomplete = fields.some((f) => ['missing', 'label_only', 'unit_missing', 'not_applicable_recorded'].includes(f.outcome));
  const unsure = fields.some((f) => f.outcome === 'uncertain');
  const anyOk = fields.some((f) => f.outcome === 'ok');
  let status: GradingStatus;
  if (bad) status = 'incorrect';
  else if (unsure) status = 'uncertain';
  else if (!anyOk) status = 'incorrect';
  else if (incomplete) status = 'partial';
  else status = 'correct';

  const feedback: string[] = [];
  for (const f of fields) {
    if (f.outcome === 'mismatch') feedback.push(`${f.label}: 사례와 다름 (사례 ${f.expected}, 기록 ${f.found ?? ''})`);
    if (f.outcome === 'wrong_unit') feedback.push(`${f.label}: 단위 오류 (사례 ${f.expected}, 기록 ${f.found ?? ''})`);
    if (f.outcome === 'label_only') feedback.push(`${f.label}: 항목 이름만 있고 실제 내용(${f.expected})이 없음`);
    if (f.outcome === 'missing') feedback.push(`${f.label}: 기록 누락${f.expected ? ` (사례 ${f.expected})` : ''}`);
    if (f.outcome === 'unit_missing') feedback.push(`${f.label}: 단위 누락`);
    if (f.outcome === 'not_applicable_recorded') feedback.push(`${f.label}: 이 사례에 해당하지 않는 항목을 기록함`);
  }
  for (const c of contradictions) feedback.push(c.label);
  return assemble('emr_case', skillId, mode, p, reference, fields, status, rule.version, rule.status, feedback, { contradictions, numeric: numericErrors });
}
