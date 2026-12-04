import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { gradeChecklistAnswer } from '../../src/engine/grading/checklist-grader';
import { gradeWrittenAnswer } from '../../src/engine/grading/written-grader';
import type { GradingResult } from '../../src/engine/grading/types';
import { GradingModeSchema } from '../../src/schemas/grading-rule.schema';
import { FixtureFileSchema, type Fixture } from './fixtures';

/**
 * 테스트 답안 실행기. vitest 테스트와 report:grading이 같은 판정 로직을 쓴다.
 * 기대 결과는 테스트 답안 파일에 사람이 적은 값이며, 여기서 만들어내지 않는다.
 */

export const WrittenFixtureSchema = z
  .object({
    topicId: z.string(),
    mode: GradingModeSchema,
    answer: z.string(),
    expectedStatus: z.enum(['correct', 'partial', 'incorrect', 'unanswered', 'uncertain', 'not_applicable', 'ungraded']),
    expectedMissingConcepts: z.array(z.string()).optional(),
    expectedNumericErrors: z.array(z.string()).optional(),
    calculation: z.object({ volumeMl: z.number(), durationMinutes: z.number(), dropFactor: z.number() }).strict().optional(),
    case: z.string(),
    description: z.string().min(1),
  })
  .strict();
export type WrittenFixture = z.infer<typeof WrittenFixtureSchema>;

const FIXTURE_DIR = join(__dirname, 'fixtures');

export function loadChecklistFixtures(): Array<{ skillId: string; fixtures: Fixture[] }> {
  const dir = join(FIXTURE_DIR, 'checklist');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => FixtureFileSchema.parse(JSON.parse(readFileSync(join(dir, f), 'utf8'))));
}

export function loadWrittenFixtures(): WrittenFixture[] {
  const file = join(FIXTURE_DIR, 'written', 'written.json');
  if (!existsSync(file)) return [];
  return z.object({ fixtures: z.array(WrittenFixtureSchema) }).passthrough().parse(JSON.parse(readFileSync(file, 'utf8'))).fixtures;
}

export interface FixtureCheck {
  result: GradingResult;
  failures: string[];
  detail: string;
}

const sorted = (a: readonly string[]) => [...a].sort().join(',');

function compare(result: GradingResult, fx: { expectedStatus: string; expectedMissingConcepts?: string[]; expectedNumericErrors?: string[] }, extra: string[] = []): string[] {
  const failures = [...extra];
  if (result.status !== fx.expectedStatus) failures.push(`상태 ${result.status} ≠ 기대 ${fx.expectedStatus}`);
  if (fx.expectedMissingConcepts && sorted(result.missingConcepts.map((c) => c.id)) !== sorted(fx.expectedMissingConcepts))
    failures.push(`누락 개념 [${result.missingConcepts.map((c) => c.id)}] ≠ 기대 [${fx.expectedMissingConcepts}]`);
  if (fx.expectedNumericErrors && sorted(result.numericErrors.map((n) => n.ruleId)) !== sorted(fx.expectedNumericErrors))
    failures.push(`숫자 오류 [${result.numericErrors.map((n) => n.ruleId)}] ≠ 기대 [${fx.expectedNumericErrors}]`);
  return failures;
}

function detailOf(r: GradingResult): string {
  return `missing=${r.missingConcepts.map((c) => c.id)} incorrect=${r.incorrectConcepts.map((c) => c.id)} numeric=${r.numericErrors.map((n) => `${n.ruleId}:${n.outcome}`)} contra=${r.contradictionErrors.map((c) => c.ruleId)} rel=${r.relationshipErrors.map((e) => e.ruleId)} uncertain=${r.uncertainReasons.join('|')}`;
}

export function runChecklistFixture(fx: Fixture): FixtureCheck {
  const result = gradeChecklistAnswer(fx.itemId, fx.answer, fx.mode, fx.context ?? {});
  const extra: string[] = [];
  if (fx.expectedIncorrectConcepts && sorted(result.incorrectConcepts.map((c) => c.id)) !== sorted(fx.expectedIncorrectConcepts))
    extra.push(`반대 개념 [${result.incorrectConcepts.map((c) => c.id)}] ≠ 기대 [${fx.expectedIncorrectConcepts}]`);
  if (fx.expectedContradictions) {
    const got = result.contradictionErrors.filter((c) => !c.conceptId).map((c) => c.ruleId);
    if (sorted(got) !== sorted(fx.expectedContradictions)) extra.push(`모순 [${got}] ≠ 기대 [${fx.expectedContradictions}]`);
  }
  return { result, failures: compare(result, fx, extra), detail: detailOf(result) };
}

export function runWrittenFixture(fx: WrittenFixture): FixtureCheck {
  const result = gradeWrittenAnswer(fx.topicId, fx.answer, fx.mode, fx.calculation ? { calculation: fx.calculation } : {});
  return { result, failures: compare(result, fx), detail: `${detailOf(result)} fb=${result.feedback.join('|')}` };
}
