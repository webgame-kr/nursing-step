import type { GradingMode, RuleBody } from '../../schemas/grading-rule.schema';
import { DataNotFoundError, getChecklistItem } from '../../repositories/database-repository';
import type { AliasRegistry } from './alias-matcher';
import { conditionValue, type GradingContext } from './conditional-rules';
import { buildResult, emptyResult } from './feedback-builder';
import { prepareAnswer } from './normalization';
import { evaluateRule } from './rule-evaluator';
import { aliasRegistry, getChecklistRule } from './rule-store';
import { decideStatus } from './score-calculator';
import type { GradingKind, GradingResult } from './types';
import { similarity } from './verbatim';

export const DEFAULT_GRADING_MODE: GradingMode = 'strict_semantic';

/** 규칙에 채점할 내용이 있는지. 빈 규칙 객체는 작성 완료가 아니다. */
export function ruleHasContent(rule: Pick<RuleBody, 'requiredConcepts' | 'numericRules' | 'alternativeGroups'>): boolean {
  return rule.requiredConcepts.length + rule.numericRules.length + rule.alternativeGroups.length > 0;
}

/** 규칙 + 원문으로 답안 하나를 채점(체크리스트·수기 공통) */
export function gradeWithRule(
  kind: GradingKind,
  itemId: string,
  rule: RuleBody,
  reference: string,
  answer: string,
  mode: GradingMode,
  ctx: GradingContext,
  aliases: AliasRegistry = aliasRegistry,
): GradingResult {
  const prepared = prepareAnswer(answer);
  const evaluation = evaluateRule(prepared, rule, aliases, ctx);
  const sim = similarity(answer, reference);
  const decision = decideStatus(evaluation, mode, sim);
  return buildResult({ kind, itemId, mode, prepared, reference, rule, evaluation, decision, similarity: sim });
}

/**
 * 체크리스트 항목 하나의 자유서술 답안 채점.
 * - 규칙이 없거나 빈 규칙이면 ungraded(절대 정답 처리하지 않음)
 * - 임상 안전 검토 보류면 ungraded
 * - 상황에서 이 항목의 조건이 거짓이면 not_applicable
 */
export function gradeChecklistAnswer(
  itemId: string,
  answer: string,
  mode: GradingMode = DEFAULT_GRADING_MODE,
  context: GradingContext = {},
): GradingResult {
  const item = getChecklistItem(itemId);
  if (!item) throw new DataNotFoundError('checklist item', itemId);
  const rule = getChecklistRule(itemId);
  if (!rule || !ruleHasContent(rule)) {
    return emptyResult('checklist', itemId, mode, answer, item.originalText, 'ungraded', rule ?? null, '채점 규칙이 아직 없습니다. 원문과 직접 비교하세요.');
  }
  if (rule.status === 'clinical_hold') {
    return emptyResult('checklist', itemId, mode, answer, item.originalText, 'ungraded', rule, '임상 안전 검토 보류 항목이라 자동 채점하지 않습니다.');
  }
  if (rule.itemCondition && conditionValue(rule.itemCondition, context) === false) {
    return emptyResult('checklist', itemId, mode, answer, item.originalText, 'not_applicable', rule, '이 상황에서는 해당하지 않는 항목입니다.');
  }
  if (answer.trim() === '') {
    return emptyResult('checklist', itemId, mode, answer, item.originalText, 'unanswered', rule, '답안을 쓰지 않았습니다.');
  }
  return gradeWithRule('checklist', itemId, rule, item.originalText, answer, mode, context);
}
