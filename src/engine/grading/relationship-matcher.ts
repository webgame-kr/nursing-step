import type { RelationshipRule } from '../../schemas/grading-rule.schema';
import { findAny, type AliasRegistry } from './alias-matcher';
import { clauseIndexAt, type PreparedAnswer } from './normalization';

/**
 * 관계 검사.
 * - co_occurrence: "성인 → 귓바퀴를 후상방"처럼 특징이 올바른 대상과 연결되었는지(같은 절)
 * - ordered: 답안 안에서 A가 B보다 먼저 나오는지
 */

export type RelationshipOutcome = 'ok' | 'missing' | 'mismatched' | 'wrong_order' | 'not_applicable';

export interface RelationshipCheck {
  rule: RelationshipRule;
  outcome: RelationshipOutcome;
  detail?: string;
}

export function checkRelationship(p: PreparedAnswer, rule: RelationshipRule, aliases: AliasRegistry): RelationshipCheck {
  const subjects = findAny(p.compact, rule.subjectExpressions, aliases);
  const objects = findAny(p.compact, rule.objectExpressions, aliases);
  if (subjects.length === 0 || objects.length === 0) return { rule, outcome: 'missing' };

  if (rule.kind === 'ordered') {
    const s = Math.min(...subjects.map((h) => h.start));
    const o = Math.min(...objects.map((h) => h.start));
    return s < o ? { rule, outcome: 'ok' } : { rule, outcome: 'wrong_order', detail: '순서가 바뀜' };
  }

  const forbidden = rule.forbiddenObjectExpressions ? findAny(p.compact, rule.forbiddenObjectExpressions, aliases) : [];
  for (const s of subjects) {
    const clause = clauseIndexAt(p, s.start);
    if (objects.some((o) => clauseIndexAt(p, o.start) === clause)) return { rule, outcome: 'ok' };
  }
  for (const s of subjects) {
    const clause = clauseIndexAt(p, s.start);
    const wrong = forbidden.find((f) => clauseIndexAt(p, f.start) === clause);
    if (wrong) return { rule, outcome: 'mismatched', detail: `"${s.text}"에 "${wrong.text}"을(를) 연결함` };
  }
  // 둘 다 나오지만 같은 절에 없으면 연결 여부를 확인할 수 없다 → 누락으로 본다
  return { rule, outcome: 'missing', detail: '대상과 특징이 같은 문장에서 연결되지 않음' };
}
