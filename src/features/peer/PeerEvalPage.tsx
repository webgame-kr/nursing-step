import { Play, Save, Square } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { hrefOf } from '../../app/useHashRoute';
import { NumberTag, OriginalText } from '../../components/checklist/ItemText';
import { Badge } from '../../components/common/Badge';
import { PageHeader } from '../../components/common/states';
import { toast } from '../../components/common/toast';
import { Notice, Segmented } from '../../components/common/ui';
import { formatDuration, newId } from '../../engine/learning';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import { getAllSkills, getChecklist } from '../../repositories/database-repository';
import { listPeerEvals, savePeerEval, weakItemsOf, type PeerEvalRow, type PeerEvaluation } from '../../storage/peer-evals';
import { formatDate } from '../records/format';
import { startStudySession } from '../setup/start';

type Score = '0' | '1' | '2' | '-';

const SCORE_LABEL: Record<Score, string> = {
  '2': '2 정확',
  '1': '1 일부',
  '0': '0 안 함·틀림',
  '-': '평가 안 함',
};

/**
 * 실제 술기 자가·동료 평가(STEP 6 §47). 수기 시험이 아니다.
 * 실습실에서 사람이 보고 매기는 연습 평가이며, 웹이 행동을 관찰한 것처럼 표시하지 않는다. 자동 채점과 따로 저장한다.
 */
export function PeerEvalPage() {
  useStorageRevision();
  const skills = getAllSkills();
  const [skillId, setSkillId] = useState(skills[0]?.id ?? '');
  const [kind, setKind] = useState<'self' | 'peer'>('peer');
  const [performer, setPerformer] = useState('');
  const [evaluator, setEvaluator] = useState('');
  const [scores, setScores] = useState<Record<string, Score>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [startedAt, setStartedAt] = useState<string | null>(null);
  const [stoppedSec, setStoppedSec] = useState<number | null>(null);
  const [, tick] = useState(0);
  const [saved, setSaved] = useState<string | null>(null);
  const items = useMemo(() => getChecklist(skillId), [skillId]);

  useEffect(() => {
    if (!startedAt || stoppedSec !== null) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [startedAt, stoppedSec]);

  const reset = (id: string) => {
    setSkillId(id);
    setScores({});
    setReasons({});
    setStartedAt(null);
    setStoppedSec(null);
    setSaved(null);
  };
  const elapsed = startedAt ? (stoppedSec ?? Math.round((Date.now() - new Date(startedAt).getTime()) / 1000)) : null;
  const rated = items.filter((i) => (scores[i.id] ?? '-') !== '-').length;

  const save = () => {
    const now = new Date();
    const rows: PeerEvalRow[] = items.map((i) => {
      const s = scores[i.id] ?? '-';
      return {
        itemId: i.id,
        score: s === '-' ? null : (Number(s) as 0 | 1 | 2),
        reason: (reasons[i.id] ?? '').trim(),
      };
    });
    const e: PeerEvaluation = {
      id: newId('peer'),
      skillId,
      kind,
      performer: performer.trim(),
      evaluator: kind === 'self' ? performer.trim() : evaluator.trim(),
      startedAt: startedAt ?? now.toISOString(),
      durationSec: elapsed,
      savedAt: now.toISOString(),
      rows,
    };
    savePeerEval(e);
    setSaved(e.id);
    toast('평가를 저장했습니다');
  };

  const history = listPeerEvals();

  const review = (e: PeerEvaluation) => {
    const ids = weakItemsOf(e);
    startStudySession({
      skillId: e.skillId,
      mode: 'step_write',
      range: { kind: 'manual', itemIds: ids },
      itemIds: ids,
      difficulty: 'basic',
      gradingMode: 'strict_semantic',
      conditions: {},
      timer: { kind: 'none', minutes: null, onExpire: 'auto_submit' },
    });
  };

  return (
    <div className="space-y-4">
      <PageHeader
        crumbs={[{ label: '모의시험', href: hrefOf({ page: 'exam' }) }, { label: '실제 술기 평가' }]}
        title="실제 술기 자가·동료 평가"
        description="실습실에서 직접 수행한 술기를 학교 체크리스트로 평가합니다. 수기 시험과 별개입니다."
      />
      <Notice tone="warn">
        사람이 보고 매긴 연습 평가입니다. 웹이 행동을 관찰한 결과가 아닙니다. 0·1·2점은 연습용 기준이며 학교 공식 세부 판정 기준이 아닙니다. 자동 채점 결과와
        따로 저장합니다. 이름 대신 별칭을 쓰고, 실제 환자 정보는 입력하지 마세요.
      </Notice>

      <section className="space-y-3 rounded-lg border border-line bg-white p-4">
        <div>
          <div className="mb-1 text-xs text-muted">실습</div>
          <Segmented name="실습" value={skillId} onChange={reset} options={skills.map((s) => ({ value: s.id, label: s.name }))} />
        </div>
        <div>
          <div className="mb-1 text-xs text-muted">평가 방식</div>
          <Segmented
            name="평가 방식"
            value={kind}
            onChange={setKind}
            options={[
              { value: 'peer', label: '동료평가' },
              { value: 'self', label: '자가평가' },
            ]}
          />
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-xs text-muted">수행자(별칭)</span>
            <input className="field" value={performer} maxLength={30} onChange={(e) => setPerformer(e.target.value)} />
          </label>
          {kind === 'peer' && (
            <label className="text-sm">
              <span className="mb-1 block text-xs text-muted">평가자(별칭)</span>
              <input className="field" value={evaluator} maxLength={30} onChange={(e) => setEvaluator(e.target.value)} />
            </label>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {!startedAt ? (
            <button type="button" className="btn" onClick={() => setStartedAt(new Date().toISOString())}>
              <Play size={15} aria-hidden /> 수행 시간 재기 시작
            </button>
          ) : stoppedSec === null ? (
            <button type="button" className="btn" onClick={() => setStoppedSec(elapsed)}>
              <Square size={15} aria-hidden /> 멈춤
            </button>
          ) : null}
          {elapsed !== null && <span className="tabular-nums text-muted">수행 시간 {formatDuration(elapsed)}</span>}
          <span className="text-muted">
            평가한 항목 {rated} / {items.length}
          </span>
        </div>
      </section>

      <ol className="space-y-2">
        {items.map((item) => (
          <li key={item.id} className="rounded-lg border border-line bg-white p-3">
            <div className="flex items-start gap-3">
              <NumberTag item={item} />
              <OriginalText text={item.originalText} className="min-w-0 flex-1" />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Segmented
                name={`${item.number} 평가`}
                value={scores[item.id] ?? '-'}
                onChange={(v) => setScores((s) => ({ ...s, [item.id]: v }))}
                options={(['2', '1', '0', '-'] as Score[]).map((v) => ({
                  value: v,
                  label: SCORE_LABEL[v],
                }))}
              />
              {(scores[item.id] === '0' || scores[item.id] === '1') && (
                <input
                  className="field min-w-0 flex-1"
                  placeholder="감점 이유"
                  aria-label={`${item.number} 감점 이유`}
                  value={reasons[item.id] ?? ''}
                  onChange={(e) => setReasons((r) => ({ ...r, [item.id]: e.target.value }))}
                />
              )}
            </div>
          </li>
        ))}
      </ol>

      <div className="sticky bottom-16 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white p-3 md:bottom-2">
        <button type="button" className="btn btn-primary" disabled={rated === 0 || saved !== null} onClick={save}>
          <Save size={15} aria-hidden /> {saved ? '저장함' : '평가 저장'}
        </button>
        {saved && <span className="text-sm text-muted">저장했습니다. 아래 기록에서 취약 항목을 복습할 수 있습니다.</span>}
        {saved && (
          <button type="button" className="btn" onClick={() => reset(skillId)}>
            새 평가
          </button>
        )}
      </div>

      <section>
        <h2 className="mb-2 text-base font-semibold text-brand-900">평가 기록</h2>
        {history.length === 0 ? (
          <p className="text-sm text-muted">아직 저장한 평가가 없습니다.</p>
        ) : (
          <ul className="space-y-2">
            {history.map((e) => {
              const weak = weakItemsOf(e);
              const name = skills.find((s) => s.id === e.skillId)?.name ?? e.skillId;
              const two = e.rows.filter((r) => r.score === 2).length;
              const done = e.rows.filter((r) => r.score !== null).length;
              return (
                <li key={e.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white p-3 text-sm">
                  <b className="font-medium">{name}</b>
                  <Badge>{e.kind === 'self' ? '자가평가' : '동료평가'}</Badge>
                  <span className="text-muted">{formatDate(e.savedAt)}</span>
                  <span className="text-muted">
                    2점 {two} / 평가 {done}
                    {e.durationSec !== null && ` · ${formatDuration(e.durationSec)}`}
                  </span>
                  <button type="button" className="btn btn-sm ml-auto" disabled={weak.length === 0} onClick={() => review(e)}>
                    0·1점 항목 복습 ({weak.length})
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
