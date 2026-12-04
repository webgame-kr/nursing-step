import type { ContradictionRule } from '../../schemas/grading-rule.schema';
import { findAll, findAny, type AliasRegistry } from './alias-matcher';
import { detectNegation, isInherentlyNegative } from './negation-detector';
import { clauseIndexAt, type PreparedAnswer } from './normalization';

/**
 * 반대 행동·잘못된 수행 방법 검출.
 * 반대 표현이 "부정되지 않은 채로" 나올 때만 오류다. "물과 비누로 씻지 않고 손소독제로"는 오류가 아니다.
 */

export interface ContradictionHit {
  rule: ContradictionRule;
  matchedText: string;
  /** 부정 범위가 불확실해 반대 행동인지 확신할 수 없음 */
  uncertain: boolean;
}

export function detectContradictions(
  p: PreparedAnswer,
  rules: readonly ContradictionRule[],
  aliases: AliasRegistry,
): ContradictionHit[] {
  const out: ContradictionHit[] = [];
  for (const rule of rules) {
    const contexts = rule.contextExpressions ? findAny(p.compact, rule.contextExpressions, aliases) : null;
    let uncertainHit: ContradictionHit | null = null;
    let found: ContradictionHit | null = null;
    for (const expr of rule.expressions) {
      const inherent = isInherentlyNegative(expr);
      for (const h of findAll(p.compact, expr, aliases)) {
        if (contexts && !contexts.some((c) => clauseIndexAt(p, c.start) === clauseIndexAt(p, h.start))) continue;
        if (inherent) {
          found = { rule, matchedText: h.text, uncertain: false };
          break;
        }
        const neg = detectNegation(p, h.start, h.end);
        if (neg.polarity === 'affirmative') {
          found = { rule, matchedText: h.text, uncertain: false };
          break;
        }
        if (neg.polarity === 'uncertain') uncertainHit ??= { rule, matchedText: h.text, uncertain: true };
      }
      if (found) break;
    }
    if (found) out.push(found);
    else if (uncertainHit) out.push(uncertainHit);
  }
  return out;
}
