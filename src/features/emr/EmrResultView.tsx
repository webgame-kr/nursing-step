import { RotateCcw } from 'lucide-react';
import type { ReactNode } from 'react';
import { hrefOf } from '../../app/useHashRoute';
import { Badge } from '../../components/common/Badge';
import { PageHeader } from '../../components/common/states';
import { Notice, Pct, StatusBadge } from '../../components/common/ui';
import { emrSourceRef, getEMRField, getEMRScenario, getEMRSource, isScenarioGradable } from '../../engine/emr';
import { GRADING_MODE_INFO } from '../../engine/grading';
import { ERROR_TYPE_LABELS, MODE_INFO, SELF_RATING_LABELS, type ResultRow, type StudyResult } from '../../engine/learning';
import { formatDate, formatSeconds } from '../records/format';
import { ScenarioPanel, ScenarioStatusNotice } from './ScenarioPanel';
import { startEmrSession } from './start-emr';

function Stat({ label, value, strong }: { label: string; value: ReactNode; strong?: boolean }) {
  return (
    <div className="bg-surface px-3 py-2">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`font-semibold tabular-nums text-brand-900 ${strong ? 'text-2xl' : 'text-lg'}`}>{value}</dd>
    </div>
  );
}

const isExtra = (r: ResultRow) => (r.errorTypes ?? []).includes('emr_unconfirmed');

function RowItem({ row }: { row: ResultRow }) {
  const field = getEMRField(row.itemId);
  return (
    <li className="px-3 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium text-ink">{isExtra(row) ? '잘못 추가된 기록' : row.number}</span>
        <StatusBadge status={row.status} />
        {field?.conditional && <Badge tone="warn">조건부</Badge>}
        {(row.errorTypes ?? [])
          .filter((t) => t !== 'emr_unconfirmed' || !isExtra(row))
          .map((t) => (
            <Badge key={t} tone={t === 'review_uncertain' || t === 'rule_missing' ? 'neutral' : 'danger'}>
              {ERROR_TYPE_LABELS[t]}
            </Badge>
          ))}
      </div>
      {isExtra(row) && <p className="mt-1 text-sm text-ink">{row.originalText}</p>}
      {row.matchedConcepts.length > 0 && <p className="mt-1 text-sm text-brand-700">{row.matchedConcepts.join(', ')}</p>}
      {row.feedback.map((f, i) => (
        <p key={i} className="mt-1 text-sm text-muted">
          {f}
        </p>
      ))}
      {row.reviewReason && <p className="mt-1 text-sm text-warn-700">검토: {row.reviewReason}</p>}
    </li>
  );
}

/**
 * EMR 결과(제출 뒤에만). 기록 요소별로 정답·부분·누락·실제 기록값 오류·해당 없음·검토 필요·잘못 추가된 기록을 보인다.
 * 기록 항목 암기 오류(기록 요소 누락)와 사례 기록값 오류는 오류 분류로 구분된다.
 */
export function EmrResultView({ result: r }: { result: StudyResult }) {
  const src = getEMRSource(r.skillId);
  const info = MODE_INFO[r.mode];
  const scenario = r.scenarioId ? getEMRScenario(r.scenarioId) : undefined;
  const answer = r.rows[0]?.userAnswer ?? '';
  const fieldRows = r.rows.filter((x) => !isExtra(x));
  const extras = r.rows.filter(isExtra);
  const count = (f: (x: ResultRow) => boolean) => fieldRows.filter(f).length;
  const isSelf = r.mode === 'emr_cover';
  const valueErrors = count(
    (x) => (x.errorTypes ?? []).includes('emr_value_wrong') || ((x.errorTypes ?? []).includes('emr_conditional') && x.status === 'incorrect'),
  );
  const missingIds = fieldRows.filter(
    (x) => (x.errorTypes ?? []).length > 0 && !(x.errorTypes ?? []).includes('review_uncertain') && !(x.errorTypes ?? []).includes('rule_missing'),
  );

  return (
    <div>
      <PageHeader
        title={`EMR 결과 — ${info.label}`}
        crumbs={[
          { label: 'EMR', href: hrefOf({ page: 'emr' }) },
          { label: src.skillName, href: hrefOf({ page: 'emr', skillId: r.skillId }) },
          { label: '결과' },
        ]}
      />
      <p className="-mt-3 mb-4 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted">
        <span>{src.skillName}</span>
        {r.gradingMode && <span>채점: {GRADING_MODE_INFO[r.gradingMode].label}</span>}
        <span>걸린 시간 {formatSeconds(r.durationSec)}</span>
        <span>{formatDate(r.finishedAt)}</span>
        <span>출처 {emrSourceRef(r.skillId)}</span>
        {r.timedOut && <Badge tone="warn">시간 종료로 자동 제출</Badge>}
        {r.examId && <Badge tone="brand">종합 실전시험</Badge>}
      </p>

      {isSelf ? (
        <Notice>자기평가 결과입니다. 자동 채점 점수와 섞지 않습니다.</Notice>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4">
            <Stat strong label="기록 정확도(연습)" value={<Pct value={r.summary.actionAccuracy} />} />
            <Stat label="정답" value={count((x) => x.status === 'correct')} />
            <Stat label="부분 정답" value={count((x) => x.status === 'partial')} />
            <Stat label="기록 누락" value={count((x) => x.status === 'missing')} />
            <Stat label="실제 기록값 오류" value={valueErrors} />
            <Stat label="해당 없음" value={count((x) => x.status === 'not_applicable')} />
            <Stat label="검토 필요·미채점" value={count((x) => x.status === 'uncertain' || x.status === 'ungraded')} />
            <Stat label="잘못 추가된 기록" value={extras.length} />
          </dl>
          {missingIds.length > 0 && (
            <div className="mt-3 rounded-lg border border-danger-200 bg-danger-50 px-4 py-3 text-sm text-danger-700">
              <b>먼저 복습할 기록 요소</b>
              <ul className="mt-1 list-disc pl-5">
                {missingIds.map((x) => (
                  <li key={x.key}>
                    {isExtra(x) ? '잘못 추가된 기록' : x.number} — {(x.errorTypes ?? []).map((t) => ERROR_TYPE_LABELS[t]).join(', ')}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="mt-3">
            <Notice>{r.scoreDisclaimer} 검토 필요·미채점은 정답으로 세지 않았습니다. 등록된 기록 요소 수는 학교 공식 배점 단위가 아닙니다.</Notice>
          </div>
        </>
      )}

      {scenario && (
        <div className="mt-4 space-y-3">
          {!isScenarioGradable(scenario) && <ScenarioStatusNotice scenario={scenario} />}
          <ScenarioPanel scenario={scenario} defaultOpen={false} />
        </div>
      )}

      {!isSelf && (
        <div className={`mt-4 grid gap-4 ${scenario ? 'lg:grid-cols-2' : ''}`}>
          <section>
            <h2 className="mb-1.5 text-sm font-semibold text-ink">내가 쓴 기록(원본)</h2>
            <div className="whitespace-pre-wrap break-words rounded-lg border border-line bg-surface p-3 text-[15px]">
              {answer.trim() ? answer : <span className="text-muted">(쓰지 않음)</span>}
            </div>
          </section>
          {scenario && (
            <section>
              <h2 className="mb-1.5 text-sm font-semibold text-ink">사례 기반 참고 기록</h2>
              <div className="whitespace-pre-wrap break-words rounded-lg border border-brand-100 bg-brand-50 p-3 text-[15px]">{scenario.referenceNote}</div>
              <p className="mt-1 text-xs text-muted">가상 사례의 참고 기록입니다. 같은 내용이면 표현이 달라도 인정합니다.</p>
            </section>
          )}
        </div>
      )}

      <div className="my-4 flex flex-wrap gap-2">
        {!isSelf && missingIds.length > 0 && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => startEmrSession({ skillId: r.skillId, mode: 'emr_recall', gradingMode: r.gradingMode ?? undefined })}
          >
            <RotateCcw size={15} aria-hidden /> EMR 기록 항목 전체 다시 쓰기
          </button>
        )}
        {r.mode === 'emr_case' && scenario && (
          <button
            type="button"
            className="btn"
            onClick={() => startEmrSession({ skillId: r.skillId, mode: 'emr_case', gradingMode: r.gradingMode ?? undefined, scenarioId: scenario.scenarioId })}
          >
            같은 사례 다시
          </button>
        )}
        {isSelf && (
          <button type="button" className="btn btn-primary" onClick={() => startEmrSession({ skillId: r.skillId, mode: 'emr_cover' })}>
            <RotateCcw size={15} aria-hidden /> 가리기 암기 다시
          </button>
        )}
        <a className="btn" href={hrefOf({ page: 'emr', skillId: r.skillId })}>
          다른 EMR 학습으로
        </a>
      </div>

      <section>
        <h2 className="mb-1.5 text-sm font-semibold text-ink">{isSelf ? '기록 요소별 자기평가' : `기록 요소별 결과 · 전체 평가 범위 ${fieldRows.length}개`}</h2>
        {isSelf ? (
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {fieldRows.map((row) => (
              <li key={row.key} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span>{row.number}</span>
                <Badge tone="brand">{r.selfRatings[row.itemId] ? SELF_RATING_LABELS[r.selfRatings[row.itemId]!] : '평가 안 함'}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {[...fieldRows, ...extras].map((row) => (
              <RowItem key={row.key} row={row} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
