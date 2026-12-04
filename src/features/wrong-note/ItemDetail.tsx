import { ExternalLink, RotateCcw } from 'lucide-react';
import { hrefOf } from '../../app/useHashRoute';
import { StatusBadge } from '../../components/common/ui';
import { EVIDENCE_LABELS, planRetests, type AttemptEntry, type ReviewItem } from '../../engine/mastery';
import { formatDate } from '../records/format';
import { useSettings } from '../settings/useSettings';
import { OutcomeBadge } from './badges';
import { itemTitle, modeLabel, rowOfAttempt, startPlan } from './review-data';

function Line({ label, items, tone }: { label: string; items: string[]; tone?: 'danger' }) {
  if (items.length === 0) return null;
  return (
    <div className="text-sm">
      <span className="text-xs text-muted">{label}: </span>
      <span className={tone === 'danger' ? 'text-danger-700' : 'text-ink'}>{items.join(', ')}</span>
    </div>
  );
}

const fmt = (ms: number | null) => (ms === null ? '—' : formatDate(new Date(ms).toISOString()));

/** 오답 항목 상세: 내 답·원본·오류 이유·이전 기록·누적 횟수·복습 상태 */
export function ItemDetail({ item, attempts }: { item: ReviewItem; attempts: AttemptEntry[] }) {
  const { fontSize } = useSettings();
  const own = attempts.filter((a) => a.sourceItemId === item.sourceItemId).sort((a, b) => b.at - a.at);
  const lastWrong = item.lastWrongAttemptId ? own.find((a) => a.id === item.lastWrongAttemptId) : undefined;
  const ctx = lastWrong ? rowOfAttempt(lastWrong) : null;
  const title = itemTitle(item);
  const plans = planRetests([item]);
  const concepts = Object.entries(item.conceptMisses).sort((a, b) => b[1] - a[1]);

  return (
    <div className="mt-3 space-y-3 border-t border-line pt-3">
      {ctx ? (
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <div className="mb-1 text-xs font-semibold text-muted">최근 틀린 답 ({fmt(lastWrong!.at)} · {modeLabel(lastWrong!.mode)})</div>
            <p className="whitespace-pre-wrap break-words rounded-md border border-line bg-canvas p-2 text-sm">{ctx.row.userAnswer || <span className="text-muted">(답 없음)</span>}</p>
          </div>
          <div>
            <div className="mb-1 text-xs font-semibold text-muted">원본 정답</div>
            <p className="original-text whitespace-pre-wrap break-words rounded-md border border-brand-100 bg-brand-50 p-2" style={{ fontSize }}>
              {ctx.row.originalText || title.text || title.label}
            </p>
          </div>
          <div className="space-y-1 md:col-span-2">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={ctx.row.status} />
              {ctx.row.orderError && <span className="text-xs text-danger-700">순서 오류(내 답 {ctx.row.userPosition ?? '?'}번째)</span>}
            </div>
            <Line label="빠진 개념" items={ctx.row.missingConcepts} tone="danger" />
            <Line label="틀린 개념" items={ctx.row.incorrectConcepts} tone="danger" />
            <Line label="수치·단위" items={ctx.row.numericErrors} tone="danger" />
            <Line label="반대 행동" items={ctx.row.contradictions} tone="danger" />
            <Line label="맞은 개념" items={ctx.row.matchedConcepts} />
            {ctx.row.reviewReason && <Line label="검토 사유" items={[ctx.row.reviewReason]} />}
            {ctx.row.feedback.length > 0 && (
              <ul className="list-disc pl-5 text-sm text-muted">
                {ctx.row.feedback.map((f, i) => (
                  <li key={i}>{f}</li>
                ))}
              </ul>
            )}
            <a className="inline-flex items-center gap-1 text-xs text-brand-700 underline" href={hrefOf({ page: 'result', resultId: ctx.result.id })}>
              <ExternalLink size={12} aria-hidden /> 그 결과 전체 보기
            </a>
          </div>
        </div>
      ) : (
        title.text && <p className="original-text rounded-md border border-brand-100 bg-brand-50 p-2" style={{ fontSize }}>{title.text}</p>
      )}

      {concepts.length > 0 && (
        <div className="text-sm">
          <span className="text-xs text-muted">자주 빠뜨린 개념(변형 문제 합산): </span>
          {concepts.map(([c, n]) => `${c} ${n}회`).join(', ')}
        </div>
      )}

      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-muted">누적 오답 / 부분</dt>
          <dd className="tabular-nums">
            {item.incorrectCount} / {item.partialCount}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">정답 · 연속 정답</dt>
          <dd className="tabular-nums">
            {item.correctCount} · {item.consecutiveCorrectCount}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">처음 틀린 날</dt>
          <dd>{fmt(item.firstIncorrectAt)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">다음 복습</dt>
          <dd>{fmt(item.nextReviewAt)}</dd>
        </div>
      </dl>
      {item.peer.wrong + item.peer.partial + item.peer.correct > 0 && (
        <p className="text-xs text-muted">
          실제 술기 평가(웹이 관찰한 결과 아님): 2점 {item.peer.correct} · 1점 {item.peer.partial} · 0점 {item.peer.wrong}
        </p>
      )}

      <details>
        <summary className="cursor-pointer text-sm text-brand-700">이전 기록 {own.length}개</summary>
        <ul className="mt-2 divide-y divide-line text-sm">
          {own.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 py-1.5">
              <span className="w-32 shrink-0 text-xs text-muted">{fmt(a.at)}</span>
              <OutcomeBadge outcome={a.outcome} />
              <span>{modeLabel(a.mode)}</span>
              <span className="text-xs text-muted">{EVIDENCE_LABELS[a.evidence]}</span>
              {a.examId && <span className="text-xs text-muted">종합 실전시험</span>}
            </li>
          ))}
        </ul>
      </details>

      <div className="flex flex-wrap gap-2">
        {plans.map((p) => (
          <button key={p.key} type="button" className="btn btn-sm" onClick={() => startPlan(p)} title={p.reason}>
            <RotateCcw size={14} aria-hidden /> {p.title}
          </button>
        ))}
      </div>
    </div>
  );
}
