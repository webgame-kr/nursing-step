import { z } from 'zod';
import { GradingModeSchema } from '../../src/schemas/grading-rule.schema';

/**
 * 채점 테스트 답안 형식. 기대 결과는 채점 엔진 출력에서 만들지 않고 원문을 보고 독립적으로 정한다.
 * expectedMissingConcepts 등을 쓰면 정확히 그 집합이어야 통과한다.
 */
export const FixtureSchema = z
  .object({
    itemId: z.string().min(1),
    mode: GradingModeSchema,
    answer: z.string(),
    expectedStatus: z.enum(['correct', 'partial', 'incorrect', 'unanswered', 'uncertain', 'not_applicable', 'ungraded']),
    expectedMissingConcepts: z.array(z.string()).optional(),
    expectedIncorrectConcepts: z.array(z.string()).optional(),
    expectedNumericErrors: z.array(z.string()).optional(),
    expectedContradictions: z.array(z.string()).optional(),
    context: z.object({ scenario: z.object({ conditions: z.record(z.string(), z.boolean()) }).strict().optional() }).strict().optional(),
    /** 답안 유형: verbatim, paraphrase, core_only, missing_detail, wrong_method, negation, numeric_error, extra_content, condition, other */
    case: z.enum(['verbatim', 'paraphrase', 'core_only', 'missing_detail', 'wrong_method', 'negation', 'numeric_error', 'extra_content', 'condition', 'other']),
    description: z.string().min(1),
  })
  .strict();

export type Fixture = z.infer<typeof FixtureSchema>;
export const FixtureFileSchema = z.object({ skillId: z.string(), fixtures: z.array(FixtureSchema).min(1) }).strict();
