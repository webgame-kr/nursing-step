import { hrefOf } from '../../app/useHashRoute';
import { Panel } from '../../components/common/Panel';
import { Notice } from '../../components/common/ui';
import { getChecklistItem } from '../../repositories/database-repository';
import { formatDate, formatSeconds } from '../records/format';
import { skillName, usePeerEvals } from './review-data';

/**
 * 실제 술기 자가·동료 평가 기록(STEP 6에서 저장). 수기 시험과 별개이며 웹이 관찰한 결과가 아니다.
 * 자동 채점 결과·숙련도와 섞지 않고 따로 보인다. 0·1·2점 세부 기준은 공식 기준이 확인되지 않은 연습용이다.
 */
export function PeerEvalPanel() {
  const evals = usePeerEvals();
  return (
    <Panel title="실제 술기 자가·동료 평가">
      <Notice>실제 술기 자가·동료 평가 — 웹이 관찰한 결과 아님. 자동 채점·숙련도에 반영하지 않습니다. 점수 기준은 연습용입니다.</Notice>
      {evals.length === 0 ? (
        <p className="mt-3 text-sm text-muted">
          저장된 평가가 없습니다.{' '}
          <a className="text-brand-700 underline" href={hrefOf({ page: 'peer' })}>
            실제 술기 평가
          </a>
          에서 실습실 평가를 기록할 수 있습니다.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {evals.map((e) => {
            const low = (e.rows ?? []).filter((r) => r.score !== null && r.score < 2);
            const scored = (e.rows ?? []).filter((r) => r.score !== null);
            return (
              <li key={e.id} className="rounded-lg border border-line bg-white p-3 text-sm">
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  <b className="text-brand-900">{skillName(e.skillId)}</b>
                  {e.savedAt && <span className="text-muted">{formatDate(e.savedAt)}</span>}
                  {e.performer && <span className="text-muted">수행자 {e.performer}</span>}
                  {e.evaluator && <span className="text-muted">평가자 {e.evaluator}</span>}
                  {typeof e.durationSec === 'number' && <span className="text-muted">수행 {formatSeconds(e.durationSec)}</span>}
                  <span className="ml-auto tabular-nums text-muted">
                    평가 {scored.length}행 · 2점 미만 {low.length}행
                  </span>
                </div>
                {low.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {low.map((r) => {
                      const item = getChecklistItem(r.itemId);
                      return (
                        <li key={r.itemId} className="flex gap-2">
                          <span className="w-12 shrink-0 font-semibold tabular-nums">{item?.number ?? r.itemId}</span>
                          <span className="w-8 shrink-0 tabular-nums">{r.score}점</span>
                          <span className="min-w-0 flex-1 break-words text-muted">
                            {item?.originalText}
                            {r.reason && <span className="block text-ink">감점 이유: {r.reason}</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
