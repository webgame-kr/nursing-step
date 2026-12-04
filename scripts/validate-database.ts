/**
 * 데이터 검증. 실행: npm run validate:data
 *
 * 1) 원본 파일이 manifest에 기록된 SHA-256과 같은지(원본 보존)
 * 2) 정규화 파일을 다시 합치면 원본과 같은지(분리 중 누락·변경 없음)
 * 3) 스키마 → 관계·참조 → 회귀 기준값(실제 집계 vs 기대값)
 * 원본 JSON의 validation 필드는 읽지 않는다.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { dataset } from '../src/data';
import { recombine } from '../src/data/import/recombine';
import { formatIssue } from '../src/data/validation/format';
import { getDatabaseSummary, getGradingStatusSummary, getValidationReport } from '../src/repositories/database-repository';

const root = resolve(__dirname, '..');
let failed = false;
const line = (ok: boolean, text: string) => {
  if (!ok) failed = true;
  console.log(`${ok ? '  OK ' : ' FAIL'}  ${text}`);
};

console.log('\n[1] 원본 보존');
const rawPath = resolve(root, dataset.manifest?.rawPath ?? 'data/raw/nursing_step_database.json');
const rawBytes = readFileSync(rawPath);
const sha = createHash('sha256').update(rawBytes).digest('hex');
line(sha === dataset.manifest?.rawSha256, `원본 SHA-256 ${sha.slice(0, 16)}… = manifest`);

console.log('\n[2] 정규화 → 재결합 = 원본');
const raw = JSON.parse(rawBytes.toString('utf8'));
line(isDeepStrictEqual(recombine(dataset), raw), '정규화 파일을 다시 합친 결과가 원본과 완전히 같음');

console.log('\n[3] 스키마·관계 검사');
const report = getValidationReport();
line(report.loadIssues.length === 0, `스키마 오류 ${report.loadIssues.length}건`);
report.loadIssues.forEach((i) => console.log(`        ${formatIssue(i)}`));
line(report.relationIssues.length === 0, `관계·참조 오류 ${report.relationIssues.length}건`);
report.relationIssues.forEach((i) => console.log(`        ${formatIssue(i)}`));

console.log('\n[4] 회귀 기준값 (실제 집계 / 기대값)');
for (const b of report.baseline) line(b.ok, `${b.label.padEnd(26)} ${String(b.actual).padStart(4)} / ${b.expected}`);

const s = getDatabaseSummary();
const g = getGradingStatusSummary();
console.log('\n[요약]');
console.table(
  Object.entries(s.rowsBySkill).map(([id, rows]) => ({
    실습: id,
    행수: rows,
    마지막기본번호: s.lastMainNumberBySkill[id],
    EMR: s.emrItemBySkill[id],
  })),
);
console.log(
  `원본 DB grading 필드(채점에 안 씀, 실제 규칙은 npm run report:grading) — 체크리스트: 초안 ${g.checklist.draft}, 미작성 ${g.checklist.not_authored}, 검증 ${g.checklist.validated} / ` +
    `수기: 미작성 ${g.written.not_authored}, 임상 보류 ${g.written.clinical_hold} / EMR 별칭 검토 필요 ${g.emrFieldRulesReviewRequired} / 자동 채점 활성 ${g.autoGradingEnabled}`,
);

console.log(failed ? '\n검증 실패' : '\n검증 통과');
process.exit(failed ? 1 : 0);
