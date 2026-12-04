import type { NumericRule } from '../../schemas/grading-rule.schema';
import { findAny, type AliasRegistry } from './alias-matcher';
import { clauseIndexAt, type PreparedAnswer } from './normalization';
import { convert, dimensionOf, type Quantity } from './numeric-parser';

/**
 * 수치 규칙 하나를 답안에 대조한다.
 * 숫자가 "있다"는 이유만으로 인정하지 않는다. 그 숫자가 무엇의 값인지(주변 표현)를 함께 본다.
 */

export type NumericOutcome =
  | 'ok'
  /** 값은 맞지만 단위를 안 씀 */
  | 'unit_missing'
  /** 범위를 물었는데 범위 안의 값 하나만 씀 */
  | 'range_incomplete'
  /** 같은 대상의 값이 틀림 */
  | 'wrong_value'
  /** 숫자는 같지만 단위가 다름(15초 vs 15분, 5~8mm vs 5~8cm) */
  | 'wrong_unit'
  /** 맞는 숫자가 다른 대상에 연결됨(희석 과정 등) */
  | 'misbound'
  /** 맞는 숫자는 있지만 무엇의 값인지 확인할 수 없음 */
  | 'unbound'
  | 'missing'
  | 'not_applicable';

export interface NumericCheck {
  rule: NumericRule;
  outcome: NumericOutcome;
  expected: string;
  found?: string;
}

const EPS = 1e-6;
/** 같은 절 안에서 주변 표현과 이 거리(compact 글자) 안이면 연결된 것으로 본다 */
export const CONTEXT_WINDOW = 20;

export function describeRule(r: NumericRule): string {
  if (r.kind === 'range') return `${r.min}~${r.max}${r.unit}`;
  const prefix = r.kind === 'minimum' ? '최소 ' : r.kind === 'maximum' ? '최대 ' : '';
  return `${prefix}${r.value}${r.unit}`;
}

type ValueVerdict = 'ok' | 'range_incomplete' | 'wrong';

function valueVerdict(rule: NumericRule, q: Quantity, unit: string): ValueVerdict {
  const lo = unit === rule.unit ? q.min : convert(q.min, unit, rule.unit);
  const hi = unit === rule.unit ? q.max : convert(q.max, unit, rule.unit);
  if (lo === null || hi === null) return 'wrong';
  const tol = (rule.tolerance ?? 0) + EPS;
  if (rule.kind === 'range') {
    if (q.isRange && Math.abs(lo - rule.min!) <= tol && Math.abs(hi - rule.max!) <= tol) return 'ok';
    if (!q.isRange && lo >= rule.min! - tol && lo <= rule.max! + tol) return 'range_incomplete';
    return 'wrong';
  }
  // 행동 요건인 최소·최대 규칙(acceptSatisfyingValue)은 조건을 만족하는 값이면 맞다(예: 적어도 30초 → 1분 인정).
  // 단, 숫자는 같고 단위만 다른 값(30초 → 30분)은 단위 혼동으로 본다.
  if (rule.acceptSatisfyingValue && (rule.kind === 'minimum' || rule.kind === 'maximum')) {
    if (unit !== rule.unit && !q.isRange && Math.abs(q.rawMin - rule.value!) < EPS) return 'wrong';
    if (rule.kind === 'minimum') return lo >= rule.value! - tol ? 'ok' : 'wrong';
    return hi <= rule.value! + tol ? 'ok' : 'wrong';
  }
  return !q.isRange && Math.abs(lo - rule.value!) <= tol ? 'ok' : 'wrong';
}

/** 단위를 빼고 숫자만 같은지(단위 오류 판정용) */
function sameRawNumbers(rule: NumericRule, q: Quantity): boolean {
  if (rule.kind === 'range') return q.isRange && Math.abs(q.rawMin - rule.min!) < EPS && Math.abs(q.rawMax - rule.max!) < EPS;
  return !q.isRange && Math.abs(q.rawMin - rule.value!) < EPS;
}

function evaluate(rule: NumericRule, qs: Quantity[], expected: string): NumericCheck | null {
  const dim = dimensionOf(rule.unit);
  const sameDim = qs.filter((q) => q.unit !== null && dimensionOf(q.unit) === dim);
  const unitless = qs.filter((q) => q.unit === null);

  for (const q of sameDim) if (valueVerdict(rule, q, q.unit!) === 'ok') return { rule, outcome: 'ok', expected, found: q.raw };
  for (const q of unitless) {
    if (valueVerdict(rule, { ...q, unit: rule.unit }, rule.unit) === 'ok') return { rule, outcome: 'unit_missing', expected, found: q.raw };
  }
  for (const q of sameDim) {
    if (valueVerdict(rule, q, q.unit!) === 'range_incomplete') return { rule, outcome: 'range_incomplete', expected, found: q.raw };
  }
  // 같은 숫자인데 단위가 다르면(같은 차원이든 아니든) 단위 오류
  for (const q of qs) {
    if (q.unit !== null && q.unit !== rule.unit && sameRawNumbers(rule, q)) {
      return { rule, outcome: 'wrong_unit', expected, found: q.raw };
    }
  }
  // 같은 차원의 다른 값, 또는 단위 없는 숫자가 하나뿐이면 그 값을 틀린 값으로 본다
  const wrong = sameDim[0] ?? (qs.length === 1 ? unitless[0] : undefined);
  if (wrong) return { rule, outcome: 'wrong_value', expected, found: wrong.raw };
  return null;
}

export function checkNumeric(p: PreparedAnswer, rule: NumericRule, quantities: Quantity[], aliases: AliasRegistry): NumericCheck {
  const expected = describeRule(rule);
  const contexts = rule.contextExpressions.length > 0 ? findAny(p.compact, rule.contextExpressions, aliases) : [];

  // 같은 절이어야 연결된 것으로 본다. 절 경계("~고", "~후", 쉼표 등)를 넘으면 다른 대상의 값이다.
  // 절이 아주 긴 경우를 위해 같은 절 안에서도 CONTEXT_WINDOW를 넘으면 연결로 보지 않는다.
  const near = (q: Quantity) =>
    contexts.some(
      (c) =>
        clauseIndexAt(p, c.start) === clauseIndexAt(p, q.start) &&
        Math.min(Math.abs(q.start - c.end), Math.abs(c.start - q.end)) <= CONTEXT_WINDOW,
    );

  if (rule.contextExpressions.length === 0) {
    return evaluate(rule, quantities, expected) ?? { rule, outcome: 'missing', expected };
  }

  const bound = evaluate(rule, quantities.filter(near), expected);
  if (bound) return bound;

  // 주변 표현과 연결된 수치가 없다
  const anywhere = evaluate(rule, quantities, expected);
  if (!rule.bindingRequired) return anywhere ?? { rule, outcome: 'missing', expected };
  if (anywhere && (anywhere.outcome === 'ok' || anywhere.outcome === 'unit_missing')) {
    // 맞는 숫자가 다른 대상 옆에 있다
    return contexts.length > 0
      ? { rule, outcome: 'misbound', expected, found: anywhere.found }
      : { rule, outcome: 'unbound', expected, found: anywhere.found };
  }
  return { rule, outcome: 'missing', expected };
}
