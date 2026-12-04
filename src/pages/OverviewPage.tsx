import { CheckCircle2, XCircle } from 'lucide-react';
import { Badge } from '../components/common/Badge';
import { PageTitle, Panel, PlannedFeature, Stat } from '../components/common/Panel';
import { formatIssue } from '../data/validation/format';
import { READINESS_LABELS } from '../domain/grading/status';
import { getGradingRuleCoverage } from '../engine/grading';
import {
  getAllWrittenTopics,
  getDatabaseSummary,
  getGradingStatusSummary,
  getReviewIssues,
  getSourceDifferences,
  type DataValidationReport,
} from '../repositories/database-repository';

export function OverviewPage({ report }: { report: DataValidationReport }) {
  const s = getDatabaseSummary();
  const g = getGradingStatusSummary();
  const cov = getGradingRuleCoverage();
  const covKey = { not_authored: 'notAuthored', draft: 'draft', review_required: 'reviewRequired', clinical_hold: 'clinicalHold', validated: 'validated' } as const;
  const reviewIssues = getReviewIssues();
  const diffsToConfirm = getSourceDifferences().filter((d) => d.needsConfirmation).length;
  const flaggedTopics = getAllWrittenTopics().filter((t) => t.flags.length > 0).length;
  const failed = report.baseline.filter((b) => !b.ok);

  return (
    <>
      <PageTitle title="데이터베이스 개요" description="학교 기본간호학 실습 자료집 원문을 순서 그대로 담은 데이터의 구성과 검증 상태입니다." />

      <div className={`mb-6 flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${report.ok ? 'border-brand-100 bg-brand-50' : 'border-danger-200 bg-danger-50'}`}>
        {report.ok ? <CheckCircle2 className="mt-0.5 shrink-0 text-brand-600" size={18} /> : <XCircle className="mt-0.5 shrink-0 text-danger-700" size={18} />}
        <div>
          <div className="font-semibold">{report.ok ? '데이터 검증 통과' : '데이터 검증 실패'}</div>
          <div className="mt-0.5 text-muted">
            스키마 오류 {report.loadIssues.length}건 · 관계·참조 오류 {report.relationIssues.length}건 · 회귀 기준값 {report.baseline.length - failed.length}/
            {report.baseline.length} 일치. 원본 사진 대조는 사진이 제공되지 않아 하지 못했습니다.
          </div>
          {[...report.loadIssues, ...report.relationIssues].slice(0, 10).map((i) => (
            <div key={formatIssue(i)} className="mt-1 font-mono text-xs text-danger-700">
              {formatIssue(i)}
            </div>
          ))}
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Stat label="실습 단원" value={s.counts.skills} />
        <Stat label="체크리스트 항목" value={s.counts.checklistRows} note={`손씻기 ${s.counts.handWashItems} · 손소독 ${s.counts.handRubItems}`} />
        <Stat label="EMR 유형" value={s.counts.emrDefinitions} />
        <Stat label="수기 학습 주제" value={s.counts.writtenTopics} />
        <Stat label="원본 사진(기록)" value={s.counts.sourceImages} note="파일은 미제공" />
        <Stat label="검토 필요 사항" value={reviewIssues.length} note={`원문 간 차이 확인 ${diffsToConfirm} · flag 주제 ${flaggedTopics}`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="채점 규칙 작성 현황 (STEP 2 규칙 파일)" aside={<a href="#/dev/grading" className="text-xs text-brand-700 underline">채점 콘솔</a>}>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="pb-2 font-medium">상태</th>
                <th className="pb-2 text-right font-medium">체크리스트</th>
                <th className="pb-2 text-right font-medium">수기 주제</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {(Object.keys(READINESS_LABELS) as Array<keyof typeof READINESS_LABELS>).map((k) => (
                <tr key={k} className="border-t border-line">
                  <td className="py-1.5">{READINESS_LABELS[k]}</td>
                  <td className="py-1.5 text-right">{cov.checklistTotal[covKey[k]]}</td>
                  <td className="py-1.5 text-right">{cov.written[covKey[k]]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-muted">
            규칙은 src/data/grading-rules/에 있습니다. 규칙이 없는 항목과 임상 검토 보류 주제는 채점하지 않습니다(미채점). 초안·검토 필요 규칙의 결과는 연습용이며 학교 공식 점수가 아닙니다.
          </p>
          <p className="mt-1 text-xs text-muted">
            참고 — 원본 DB의 grading 필드(채점에 쓰지 않음): 체크리스트 초안 {g.checklist.draft} · 미작성 {g.checklist.not_authored} / 수기 미작성 {g.written.not_authored} · 보류 {g.written.clinical_hold}
          </p>
        </Panel>

        <Panel title="회귀 기준값 (실제 집계 / 기대값)">
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-xs tabular-nums">
              <tbody>
                {report.baseline.map((b) => (
                  <tr key={b.label} className="border-t border-line first:border-0">
                    <td className="py-1 font-mono">{b.label}</td>
                    <td className="py-1 text-right">{String(b.actual)}</td>
                    <td className="py-1 text-right text-muted">{String(b.expected)}</td>
                    <td className="py-1 pl-2 text-right">{b.ok ? <Badge tone="ok">일치</Badge> : <Badge tone="danger">불일치</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>

        <Panel title="개발 단계" className="lg:col-span-2">
          <p className="mb-2 text-sm">
            완료 <strong>STEP 1</strong>: 원본 데이터 보존·검증, 데이터 구조, 공통 데이터 접근 계층, 확인용 화면.
            <br />
            현재 <strong>STEP 2</strong>: 자유서술 채점 엔진, 전체 채점 규칙, 개발자용 채점 콘솔.
          </p>
          <ul>
            <PlannedFeature step="이후 단계" label="체크리스트 수행 순서 시험" />
            <PlannedFeature step="이후 단계" label="EMR 자유서술 작성 시험" />
            <PlannedFeature step="이후 단계" label="수기 시험" />
            <PlannedFeature step="이후 단계" label="통합 채점 및 오답 복습" />
          </ul>
        </Panel>
      </div>
    </>
  );
}
