import { formatIssue } from '../src/data/validation/format';
import { validateGradingRules } from '../src/engine/grading/rule-validation';

/**
 * 채점 규칙 검증: 스키마, 원문 근거, 별칭·조건 참조, 핵심 개념 유무, 원문 자기 채점(세 모드 모두 정답).
 * 실패하면 종료 코드 1.
 */
const report = validateGradingRules();
console.log(`체크리스트 규칙 ${report.checklistRules}개 · 수기 규칙 ${report.writtenRules}개 · EMR 규칙 ${report.emrRules}개`);
if (report.issues.length === 0) {
  console.log('채점 규칙 검증 통과');
} else {
  for (const i of report.issues) console.log(formatIssue(i));
  console.log(`\n채점 규칙 검증 실패: ${report.issues.length}건`);
  process.exitCode = 1;
}
