import type { ConditionalRule } from '../../schemas/grading-rule.schema';
import { conditionDefinitions } from './rule-store';

/**
 * 조건부 행동 처리.
 *
 * 두 시험을 구분한다.
 * - 원문 암기 시험(scenario 없음): 조건은 "모름". 원문에 있는 조건부 설명은 학습 대상으로 남긴다(whenUnknown).
 * - 상황이 주어진 실전 시험(scenario 있음): 활성 조건에 따라 평가하고, 해당 없는 개념·항목은 not_applicable.
 */

export interface GradingScenario {
  /** 조건 키 → 참/거짓. 없는 키는 "모름" */
  conditions: Readonly<Record<string, boolean>>;
}

export interface GradingContext {
  scenario?: GradingScenario;
}

export type Applicability = 'required' | 'optional' | 'not_applicable';

/** "!key" 형식을 풀어 [키, 반전 여부] */
export function parseConditionRef(ref: string): [key: string, negated: boolean] {
  return ref.startsWith('!') ? [ref.slice(1), true] : [ref, false];
}

/** 조건 참조의 진리값. 모르면 null */
export function conditionValue(ref: string, ctx: GradingContext): boolean | null {
  const [key, negated] = parseConditionRef(ref);
  const conds = ctx.scenario?.conditions;
  let v = conds?.[key];
  // 같은 배타 묶음(예: 근육주사 네 부위, 알약/물약)의 다른 조건이 참이면 이 조건은 거짓이다
  if (v === undefined && conds) {
    const group = conditionDefinitions.get(key)?.exclusiveGroup;
    if (group && Object.entries(conds).some(([k, val]) => val && k !== key && conditionDefinitions.get(k)?.exclusiveGroup === group)) v = false;
  }
  if (v === undefined) return null;
  return negated ? !v : v;
}

/**
 * appliesWhen이 붙은 개념·수치·반대 규칙이 이번 채점에서 어떤 대우를 받는지.
 * declared: 항목의 conditionalRules
 */
export function applicability(
  appliesWhen: string | undefined,
  declared: readonly ConditionalRule[],
  ctx: GradingContext,
): Applicability {
  if (!appliesWhen) return 'required';
  const v = conditionValue(appliesWhen, ctx);
  if (v === true) return 'required';
  if (v === false) return 'not_applicable';
  const [key] = parseConditionRef(appliesWhen);
  const decl = declared.find((d) => d.conditionKey === key);
  return decl?.whenUnknown === 'optional' ? 'optional' : 'required';
}
