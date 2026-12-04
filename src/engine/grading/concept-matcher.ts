import type { ConceptRule } from '../../schemas/grading-rule.schema';
import { findAll, type AliasRegistry, type ExpressionHit } from './alias-matcher';
import { detectNegation, isInherentlyNegative, type Polarity } from './negation-detector';
import type { PreparedAnswer } from './normalization';

/**
 * 개념 하나가 답안에 있는지 본다.
 * 단어가 "있는지"만 보지 않고, 그 표현이 긍정인지 부정인지까지 확인한다.
 * - 원문이 "한다"인 개념(affirmative): 긍정으로 나와야 충족, 부정으로만 나오면 반대 행동
 * - 원문이 "하지 않는다"인 개념(negative): 부정으로 나와야 충족, 긍정으로 나오면 반대 행동
 */

export type ConceptOutcome = 'matched' | 'missing' | 'contradicted' | 'uncertain' | 'not_applicable';

export interface ConceptHit extends ExpressionHit {
  polarity: Polarity;
}

export interface ConceptMatch {
  concept: ConceptRule;
  outcome: ConceptOutcome;
  hit?: ConceptHit;
  reason?: string;
}

function hitsFor(p: PreparedAnswer, expression: string, aliases: AliasRegistry): ConceptHit[] {
  // 표현 자체에 부정이 들어 있을 때만(예: "문지르지 않") 그 매칭을 부정으로 본다
  const inherent = isInherentlyNegative(expression);
  return findAll(p.compact, expression, aliases).map((h) => {
    if (inherent) return { ...h, polarity: 'negated' as const };
    const neg = detectNegation(p, h.start, h.end);
    return { ...h, polarity: neg.polarity };
  });
}

function judge(hits: ConceptHit[], wantNegated: boolean): { outcome: ConceptOutcome; hit?: ConceptHit } {
  const good = hits.find((h) => h.polarity === (wantNegated ? 'negated' : 'affirmative'));
  if (good) return { outcome: 'matched', hit: good };
  const unsure = hits.find((h) => h.polarity === 'uncertain');
  if (unsure) return { outcome: 'uncertain', hit: unsure };
  const opposite = hits[0];
  if (opposite) return { outcome: 'contradicted', hit: opposite };
  return { outcome: 'missing' };
}

export function matchConcept(p: PreparedAnswer, concept: ConceptRule, aliases: AliasRegistry): ConceptMatch {
  const wantNegated = concept.polarity === 'negative';
  const strategy = concept.matchStrategy ?? 'any_expression';

  if (strategy === 'all_expressions') {
    let first: ConceptHit | undefined;
    for (const expr of concept.acceptedExpressions) {
      const r = judge(hitsFor(p, expr, aliases), wantNegated);
      if (r.outcome !== 'matched') return { concept, ...r, reason: r.outcome === 'uncertain' ? '부정 범위 불명확' : undefined };
      first ??= r.hit;
    }
    return { concept, outcome: 'matched', hit: first };
  }

  const all = concept.acceptedExpressions.flatMap((e) => hitsFor(p, e, aliases));
  const r = judge(all, wantNegated);
  return { concept, ...r, reason: r.outcome === 'uncertain' ? '부정 표현이 어떤 행동에 걸리는지 불명확' : undefined };
}
