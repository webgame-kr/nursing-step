import { Badge } from '../../components/common/Badge';
import { Notice } from '../../components/common/ui';
import { REVIEW_STATUS_LABELS, type EMRScenario } from '../../engine/emr';

/**
 * 사례 자료(처방지·경과). 기록 항목 순서로 다시 늘어놓지 않고, 처방지와 시간 순 경과로만 보인다.
 */
export function ScenarioPanel({ scenario, defaultOpen = true }: { scenario: EMRScenario; defaultOpen?: boolean }) {
  const events = [
    ...scenario.procedureEvents.map((e) => ({ time: e.time, text: e.text })),
    ...scenario.observationEvents.map((e) => ({ time: e.time, text: e.text })),
  ].sort((a, b) => (a.time ?? '99:99').localeCompare(b.time ?? '99:99'));
  return (
    <details open={defaultOpen} className="rounded-lg border border-line bg-surface">
      <summary className="cursor-pointer select-none px-4 py-3 text-sm font-semibold text-brand-900">가상 환자 사례 — {scenario.title}</summary>
      <div className="space-y-3 border-t border-line px-4 py-3 text-[15px]">
        <ScenarioStatusNotice scenario={scenario} />
        <p className="text-ink">{scenario.patientContext.summary}</p>
        <div>
          <div className="mb-1 text-xs font-semibold text-muted">처방지(가상)</div>
          <ul className="space-y-1 rounded-md border border-line bg-canvas px-3 py-2">
            {scenario.medicationOrder.map((l, i) => (
              <li key={i} className="break-words">
                {l}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div className="mb-1 text-xs font-semibold text-muted">경과(관찰·시행 결과)</div>
          <ol className="space-y-1">
            {events.map((e, i) => (
              <li key={i} className="flex gap-3">
                <span className="w-12 shrink-0 tabular-nums text-muted">{e.time ?? '—'}</span>
                <span className="min-w-0 flex-1 break-words">{e.text}</span>
              </li>
            ))}
          </ol>
        </div>
        <p className="text-xs text-muted">
          기록자: {scenario.recordingAuthor.name}({scenario.recordingAuthor.role}) · 실제 환자 정보가 아닌 가상 사례입니다.
        </p>
      </div>
    </details>
  );
}

export function ScenarioStatusNotice({ scenario }: { scenario: Pick<EMRScenario, 'reviewStatus' | 'reviewNote'> }) {
  return (
    <Notice tone={scenario.reviewStatus === 'verified' ? 'info' : 'warn'}>
      <Badge tone={scenario.reviewStatus === 'needs_review' ? 'danger' : 'warn'}>{REVIEW_STATUS_LABELS[scenario.reviewStatus]}</Badge>{' '}
      <span>{scenario.reviewNote}</span>
    </Notice>
  );
}
