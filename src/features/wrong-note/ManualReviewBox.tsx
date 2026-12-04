import { ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { Notice, StatusBadge } from '../../components/common/ui';
import { canJudgeManually, type AttemptEntry, type ManualJudgment } from '../../engine/mastery';
import { removeJudgment, saveJudgment } from '../../storage/review-items';
import { formatDate } from '../records/format';
import { OutcomeBadge } from './badges';
import { itemTitle, modeLabel, rowOfAttempt } from './review-data';

const VERDICTS: Array<{ v: ManualJudgment['verdict']; label: string }> = [
  { v: 'correct', label: '정답' },
  { v: 'partial', label: '부분 정답' },
  { v: 'wrong', label: '오답' },
];

/**
 * 자동 판단 검토함(§63). 규칙 기반 채점이 확정하지 못한 답안을 보고 직접 판정한다.
 * - 자동 판정은 그대로 두고 사용자 판정을 따로 저장한다(숙련도에는 자기평가 수준으로 반영).
 * - 사용자 판정은 채점 규칙·동의어 사전을 바꾸지 않는다.
 * - 임상 안전 검토 보류·채점 규칙 없음은 사용자 판정으로 풀 수 없다.
 */
export function ManualReviewBox({ attempts, judgments }: { attempts: AttemptEntry[]; judgments: ManualJudgment[] }) {
  const [error, setError] = useState<string | null>(null);
  const jm = new Map(judgments.map((j) => [j.attemptId, j]));
  const pending = attempts.filter((a) => a.outcome === 'pending').sort((a, b) => b.at - a.at);
  if (pending.length === 0) return <p className="text-sm text-muted">자동 판단이 보류된 답안이 없습니다.</p>;
  return (
    <div className="space-y-3">
      <Notice>
        자동 채점이 확정하지 못한 답안입니다. 직접 판정해도 자동 판정 기록은 그대로 남고, 채점 규칙에는 반영되지 않습니다. 임상 안전 검토 보류 주제와 채점 규칙이 없는 항목은 직접 판정할 수 없습니다.
      </Notice>
      {error && <Notice tone="warn">{error}</Notice>}
      <ul className="space-y-2">
        {pending.slice(0, 60).map((a) => {
          const ctx = rowOfAttempt(a);
          const t = itemTitle(a);
          const j = jm.get(a.id);
          const judgeable = canJudgeManually(a);
          const hold = a.errorTypes.includes('clinical_hold');
          return (
            <li key={a.id} className="rounded-lg border border-line bg-white p-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <b className="text-brand-900">
                  {t.scope} · {t.label}
                </b>
                {ctx && <StatusBadge status={ctx.row.status} />}
                <span className="text-xs text-muted">
                  {modeLabel(a.mode)} · {formatDate(new Date(a.at).toISOString())}
                </span>
                {j && <OutcomeBadge outcome={j.verdict} label={`내 판정: ${VERDICTS.find((x) => x.v === j.verdict)!.label}`} />}
              </div>
              {ctx && (
                <div className="mt-2 grid gap-2 text-sm md:grid-cols-2">
                  <div>
                    <div className="text-xs text-muted">내 답</div>
                    <p className="whitespace-pre-wrap break-words">{ctx.row.userAnswer || '(답 없음)'}</p>
                  </div>
                  <div>
                    <div className="text-xs text-muted">원본 정답</div>
                    <p className="original-text whitespace-pre-wrap break-words">{ctx.row.originalText}</p>
                  </div>
                  <div className="space-y-0.5 md:col-span-2 text-xs text-muted">
                    {ctx.row.matchedConcepts.length > 0 && <div>인정된 개념: {ctx.row.matchedConcepts.join(', ')}</div>}
                    {ctx.row.missingConcepts.length > 0 && <div>찾지 못한 개념: {ctx.row.missingConcepts.join(', ')}</div>}
                    {ctx.row.numericErrors.length > 0 && <div>수치·조건 검사: {ctx.row.numericErrors.join(', ')}</div>}
                    {ctx.row.reviewReason && <div>검토 필요 사유: {ctx.row.reviewReason}</div>}
                  </div>
                </div>
              )}
              {judgeable ? (
                <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="직접 판정">
                  {VERDICTS.map((x) => (
                    <button
                      key={x.v}
                      type="button"
                      className={`btn btn-sm ${j?.verdict === x.v ? 'btn-primary' : ''}`}
                      aria-pressed={j?.verdict === x.v}
                      onClick={() => setError(saveJudgment(a.id, x.v, canJudgeManually))}
                    >
                      {x.label}
                    </button>
                  ))}
                  {j && (
                    <button type="button" className="btn btn-sm" onClick={() => removeJudgment(a.id)}>
                      판정 취소
                    </button>
                  )}
                </div>
              ) : (
                <p className="mt-2 flex items-center gap-1 text-xs text-muted">
                  {hold && <ShieldAlert size={13} aria-hidden />}
                  {hold ? '임상 안전 검토 보류 — 자동 채점·정답 학습에 쓰지 않습니다.' : '채점 규칙이 없어 판정을 보류합니다.'}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      {pending.length > 60 && <p className="text-xs text-muted">최근 60개만 보입니다(전체 {pending.length}개).</p>}
    </div>
  );
}
