import { getGradingRuleCoverage, type FixtureOutcome } from '../src/engine/grading/coverage';
import { getAllSkills } from '../src/repositories/database-repository';
import { loadChecklistFixtures, loadWrittenFixtures, runChecklistFixture, runWrittenFixture } from '../tests/grading/fixture-runner';

/**
 * 채점 규칙 구축률과 테스트 답안 실행 결과를 출력한다.
 * "테스트 완료" = 그 항목 테스트 답안이 3개 이상, 정답·비정답 사례가 모두 있고 전부 통과(임상 보류는 전부 미채점 확인).
 * 실패한 테스트 답안이 있으면 종료 코드 1.
 */

const outcomes: FixtureOutcome[] = [];
const failures: string[] = [];
const uncertain: string[] = [];
const byCase = new Map<string, { total: number; passed: number }>();

function record(kind: string, itemId: string, mode: string, caseName: string, expected: FixtureOutcome['expectedStatus'], answer: string, check: ReturnType<typeof runChecklistFixture>) {
  const passed = check.failures.length === 0;
  outcomes.push({ itemId, expectedStatus: expected, passed });
  const c = byCase.get(caseName) ?? { total: 0, passed: 0 };
  c.total++;
  if (passed) c.passed++;
  byCase.set(caseName, c);
  if (!passed) failures.push(`[${kind}] ${itemId} (${mode}/${caseName}) "${answer.slice(0, 60)}" → ${check.failures.join('; ')}`);
  if (check.result.status === 'uncertain') uncertain.push(`${itemId} (${mode}/${caseName}): ${check.result.uncertainReasons.join(' / ') || '사유 없음'}`);
}

for (const file of loadChecklistFixtures()) {
  for (const fx of file.fixtures) record('체크리스트', fx.itemId, fx.mode, fx.case, fx.expectedStatus, fx.answer, runChecklistFixture(fx));
}
for (const fx of loadWrittenFixtures()) record('수기', fx.topicId, fx.mode, fx.case, fx.expectedStatus, fx.answer, runWrittenFixture(fx));

const cov = getGradingRuleCoverage(outcomes);
const names = new Map(getAllSkills().map((s) => [s.id, s.name]));
const pad = (s: string | number, n: number) => String(s).padEnd(n);

console.log('# 채점 규칙 구축 현황\n');
console.log(`${pad('구분', 22)}${pad('전체', 6)}${pad('작성', 6)}${pad('초안', 6)}${pad('검토필요', 9)}${pad('검증', 6)}${pad('보류', 6)}${pad('미작성', 7)}테스트완료`);
for (const r of [...cov.checklist, cov.checklistTotal, cov.written]) {
  const label = r.id === 'all' ? '체크리스트 합계' : r.id === 'written' ? '수기 주제' : names.get(r.id) ?? r.id;
  console.log(`${pad(label, 22)}${pad(r.total, 6)}${pad(r.authored, 6)}${pad(r.draft, 6)}${pad(r.reviewRequired, 9)}${pad(r.validated, 6)}${pad(r.clinicalHold, 6)}${pad(r.notAuthored, 7)}${r.tested}`);
}
console.log('\n# EMR 규칙');
for (const e of cov.emr) console.log(`- ${names.get(e.skillId) ?? e.skillId}: ${e.fields}개 항목 · ${e.status} · 기억 채점 ${e.recall ? '가능' : '불가'} · 사례 채점 ${e.caseBased ? '지원' : '불가'}(확인용 가상 사례 ${e.sampleScenarios}개)`);

console.log('\n# 테스트 답안 실행');
const passedCount = outcomes.filter((o) => o.passed).length;
console.log(`전체 ${outcomes.length}개 · 통과 ${passedCount}개 · 실패 ${outcomes.length - passedCount}개`);
for (const [k, v] of [...byCase].sort()) console.log(`- ${pad(k, 16)}${v.passed}/${v.total}`);

console.log(`\n# 검토 필요(uncertain) 판정 ${uncertain.length}건`);
for (const u of uncertain.slice(0, 40)) console.log(`- ${u}`);
if (uncertain.length > 40) console.log(`… 외 ${uncertain.length - 40}건`);

if (failures.length) {
  console.log(`\n# 실패 ${failures.length}건`);
  for (const f of failures) console.log(`- ${f}`);
  process.exitCode = 1;
}
