import type { AlternativeGroup, ConceptRule, RuleBody } from '../../schemas/grading-rule.schema';
import type { AliasRegistry } from './alias-matcher';
import { matchConcept, type ConceptMatch } from './concept-matcher';
import { applicability, conditionValue, type Applicability, type GradingContext } from './conditional-rules';
import { detectContradictions, type ContradictionHit } from './contradiction-detector';
import { clauseCompactRange, type PreparedAnswer } from './normalization';
import { extractQuantities } from './numeric-parser';
import { checkNumeric, type NumericCheck } from './numeric-validator';
import { checkRelationship, type RelationshipCheck } from './relationship-matcher';

/**
 * 규칙 하나를 답안에 적용한 "사실" 모음. 판정(정답/부분/오답)은 score-calculator가 한다.
 * 체크리스트·수기·순서 채점이 모두 이 함수를 공유한다.
 */

export interface EvaluatedConcept extends ConceptMatch {
  applicability: Applicability;
  /** 이번 채점에서 실제로 필수인지(조건 반영) */
  effectiveRequired: boolean;
  /** 대체 표현 묶음에 속하면 그 묶음 ID */
  groupId?: string;
}

export interface EvaluatedGroup {
  group: AlternativeGroup;
  matchedCount: number;
  met: boolean;
}

export interface EvaluatedNumeric extends NumericCheck {
  applicability: Applicability;
}

export interface Evaluation {
  concepts: EvaluatedConcept[];
  groups: EvaluatedGroup[];
  numerics: EvaluatedNumeric[];
  contradictions: ContradictionHit[];
  relationships: RelationshipCheck[];
  /** 개념·수치·반대 표현 어느 것에도 걸리지 않은 절 */
  extraStatements: string[];
  /** 가중치 반영 필수 개념 충족률 */
  coverage: number;
}

function weightOf(c: ConceptRule): number {
  return c.weight ?? (c.critical ? 2 : 1);
}

export function evaluateRule(p: PreparedAnswer, rule: RuleBody, aliases: AliasRegistry, ctx: GradingContext): Evaluation {
  const declared = rule.conditionalRules;
  const groupOf = new Map<string, string>();
  for (const g of rule.alternativeGroups) for (const id of g.conceptIds) groupOf.set(id, g.id);

  const concepts: EvaluatedConcept[] = [...rule.requiredConcepts, ...rule.optionalConcepts].map((c) => {
    const app = c.recallOnly && ctx.scenario ? 'not_applicable' : applicability(c.appliesWhen, declared, ctx);
    if (app === 'not_applicable') return { concept: c, outcome: 'not_applicable', applicability: app, effectiveRequired: false };
    const m = matchConcept(p, c, aliases);
    return { ...m, applicability: app, effectiveRequired: c.required && app === 'required', groupId: groupOf.get(c.id) };
  });

  const groups: EvaluatedGroup[] = rule.alternativeGroups.map((g) => {
    const matchedCount = concepts.filter((c) => g.conceptIds.includes(c.concept.id) && c.outcome === 'matched').length;
    return { group: g, matchedCount, met: matchedCount >= g.minMatches };
  });

  const quantities = extractQuantities(p);
  const numerics: EvaluatedNumeric[] = rule.numericRules.map((r) => {
    const app = applicability(r.appliesWhen, declared, ctx);
    if (app === 'not_applicable') return { rule: r, outcome: 'not_applicable', expected: '', applicability: app };
    return { ...checkNumeric(p, r, quantities, aliases), applicability: app };
  });

  // 조건이 붙은 반대 규칙·관계 규칙은 그 조건이 "확실히 참"일 때만 검사한다(원문 암기 시험에서는 끈다)
  const activeContradictions = rule.contradictions.filter((c) => !c.appliesWhen || conditionValue(c.appliesWhen, ctx) === true);
  const contradictions = detectContradictions(p, activeContradictions, aliases);

  const relationships = rule.relationshipRules
    .filter((r) => !r.appliesWhen || conditionValue(r.appliesWhen, ctx) === true)
    .map((r) => checkRelationship(p, r, aliases));

  // 어느 규칙에도 걸리지 않은 절
  const spans: Array<[number, number]> = [];
  for (const c of concepts) if (c.hit) spans.push([c.hit.start, c.hit.end]);
  for (const q of quantities) spans.push([q.start, q.end]);
  const extraStatements: string[] = [];
  p.clauses.forEach((clause, i) => {
    const [s, e] = clauseCompactRange(p, i);
    if (e - s < 4) return;
    if (spans.some(([a, b]) => a < e && b > s)) return;
    extraStatements.push(p.normalized.slice(clause.start, clause.end).trim());
  });

  const counted = concepts.filter((c) => c.effectiveRequired && !c.groupId);
  const groupWeight = groups.filter((g) => g.group.required);
  const total = counted.reduce((n, c) => n + weightOf(c.concept), 0) + groupWeight.reduce((n, g) => n + (g.group.critical ? 2 : 1), 0);
  const got =
    counted.filter((c) => c.outcome === 'matched').reduce((n, c) => n + weightOf(c.concept), 0) +
    groupWeight.filter((g) => g.met).reduce((n, g) => n + (g.group.critical ? 2 : 1), 0);

  return { concepts, groups, numerics, contradictions, relationships, extraStatements, coverage: total === 0 ? 1 : got / total };
}
