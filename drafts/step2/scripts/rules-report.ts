/**
 * 채점 규칙 작성 현황 보고. 실행: npm run rules:report
 * 어떤 항목이 아직 rule_pending(자동 채점 불가)인지 한눈에 본다.
 */
import { database, effectiveChecklistGrading, effectiveWrittenGrading } from '../src/domain/database';
import { hasUsableRule } from '../src/grading/grade';

const rows = database.skills.map((s) => {
  const ready = s.checklist.filter((c) => hasUsableRule(effectiveChecklistGrading(c)));
  const pending = s.checklist.filter((c) => !hasUsableRule(effectiveChecklistGrading(c)));
  return { 단원: `${s.id} ${s.name}`, 항목: s.checklist.length, 채점가능: ready.length, 대기: pending.map((c) => c.id).join(', ') || '-' };
});
console.log('\n[실습 체크리스트]');
console.table(rows);

const topics = database.writtenExam.topics.map((t) => {
  const g = effectiveWrittenGrading(t);
  const state = g.status === 'hold_for_clinical_review' ? '임상 검토 보류' : hasUsableRule(g) ? '채점 가능' : '규칙 대기';
  return { 주제: t.id, 제목: t.title, 상태: state };
});
console.log('\n[수기 시험 주제]');
console.table(topics);

const totalReady = rows.reduce((n, r) => n + r.채점가능, 0);
const topicReady = topics.filter((t) => t.상태 === '채점 가능').length;
console.log(`\n체크리스트 ${totalReady}/206 채점 가능, 수기 주제 ${topicReady}/28 채점 가능`);
