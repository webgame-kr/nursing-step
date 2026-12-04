import type { GradingResult } from '../../engine/grading';
import { StatusBadge } from '../common/ui';

/** 채점 엔진 결과 한 건 보기(누락 개념·수치·반대 행동·검토 이유). 점수는 연습용 */
export function GradeFeedback({ grade, title }: { grade: GradingResult; title?: string }) {
  const numeric = grade.numericErrors.map((e) => `${e.label}: 원문 ${e.expected}${e.found ? `, 답 ${e.found}` : ''}`);
  return (
    <div className="space-y-1.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {title && <span className="text-xs text-muted">{title}</span>}
        <StatusBadge status={grade.status} />
        {grade.ruleStatus !== 'validated' && <span className="text-xs text-muted">규칙 상태: {grade.ruleStatus}</span>}
      </div>
      {grade.missingConcepts.length > 0 && <p className="text-ink">빠진 내용: {grade.missingConcepts.map((c) => c.label).join(', ')}</p>}
      {grade.incorrectConcepts.length > 0 && <p className="text-danger-700">원문과 반대: {grade.incorrectConcepts.map((c) => c.label).join(', ')}</p>}
      {numeric.length > 0 && <p className="text-danger-700">수치: {numeric.join(' / ')}</p>}
      {grade.contradictionErrors.length > 0 && (
        <p className="text-danger-700">잘못된 행동: {grade.contradictionErrors.map((c) => c.label).join(', ')}</p>
      )}
      {grade.uncertainReasons.length > 0 && <p className="text-warn-700">검토 필요: {grade.uncertainReasons.join(' / ')}</p>}
    </div>
  );
}
