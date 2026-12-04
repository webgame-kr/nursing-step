import { z } from 'zod';
import { ConceptSchema, NumericConstraintSchema } from './schema';

/**
 * 원본 DB에서 `requires_concept_rule_authoring`인 항목에 덧씌우는 채점 규칙.
 * 원본 JSON은 바꾸지 않고 src/data/grading/ 아래 별도 파일로 둔다.
 *
 * 작성 원칙
 * - 필수 개념은 그 항목의 originalText에서만 뽑는다. 일반 간호학 지식으로 보태지 않는다.
 * - acceptedExpressions의 첫 표현은 원문에 실제로 있는 표현이어야 한다(테스트가 확인).
 * - 유사 표현은 같은 뜻의 다른 말만 넣는다. 뜻이 넓어지는 말은 넣지 않는다.
 * - 원문 자체가 자기 규칙을 strict_semantic으로 통과해야 한다(테스트가 확인).
 * - 동사는 활용형이 바뀌어도 걸리도록 어간만 쓴다("씻는다" 대신 "씻").
 *   불규칙 활용은 두 형태를 모두 넣는다(예: 누워/눕는다 → "누", "눕").
 * - `*` 는 사이에 최대 12글자를 허용한다. 반대 표현(contradictions)에는 쓰지 않는다.
 */
export const AuthoredRuleSchema = z
  .object({
    requiredConcepts: z.array(ConceptSchema).default([]),
    numericConstraints: z.array(NumericConstraintSchema).default([]),
    contradictions: z.array(z.string().min(1)).default([]),
    reviewStatus: z.literal('draft_needs_instructor_review'),
    note: z.string().optional(),
  })
  .strict()
  .refine((r) => r.requiredConcepts.length + r.numericConstraints.length > 0, {
    message: '필수 개념이나 수치 조건이 하나 이상 있어야 한다',
  });

export const AuthoredRuleFileSchema = z.record(z.string(), AuthoredRuleSchema);

export type AuthoredRule = z.infer<typeof AuthoredRuleSchema>;
export type AuthoredRuleFile = z.infer<typeof AuthoredRuleFileSchema>;
