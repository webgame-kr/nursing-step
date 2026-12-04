import { useState } from 'react';
import { Panel } from '../../components/common/Panel';
import { Notice } from '../../components/common/ui';
import { DEFAULT_MASTERY_SETTINGS, EVIDENCE_LABELS, type EvidenceKind, type MasterySettings } from '../../engine/mastery';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import { getMasterySettings, resetMasterySettings, saveMasterySettings } from '../../storage/mastery-settings';
import { rebuildReviewItems } from '../../storage/review-items';

function Num({ label, value, onChange, step = 1, min = 0, max = 100 }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number }) {
  return (
    <label className="flex flex-col gap-0.5 text-xs text-muted">
      {label}
      <input className="field py-1.5 text-sm tabular-nums" type="number" inputMode="decimal" step={step} min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

/** 복습 간격·숙련도 기준(학습용 초기값, 바꿀 수 있음). 저장하면 기존 시도 기록으로 다시 계산한다 */
export function MasterySettingsPanel() {
  useStorageRevision();
  const [draft, setDraft] = useState<MasterySettings>(() => getMasterySettings());
  const [intervals, setIntervals] = useState(() => draft.intervalsDays.join(', '));
  const [msg, setMsg] = useState<{ tone: 'info' | 'warn'; text: string } | null>(null);
  const set = (patch: Partial<MasterySettings>) => setDraft((d) => ({ ...d, ...patch }));
  const setW = (k: EvidenceKind, v: number) => setDraft((d) => ({ ...d, weights: { ...d.weights, [k]: v } }));

  const save = () => {
    const iv = intervals
      .split(/[,\s]+/)
      .filter(Boolean)
      .map(Number);
    const err = saveMasterySettings({ ...draft, intervalsDays: iv }, rebuildReviewItems);
    setMsg(err ? { tone: 'warn', text: err } : { tone: 'info', text: '저장했습니다. 오답노트 숙련도·복습일을 다시 계산했습니다.' });
  };

  return (
    <Panel title="복습 간격·숙련도 기준">
      <p className="mb-3 text-sm text-muted">웹 학습용 초기값입니다(학교 공식 기준 아님). 계산식은 docs/MASTERY_RULES.md에 있습니다.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-0.5 text-xs text-muted sm:col-span-2">
          복습 간격(일, 쉼표로 구분 · 첫 값 0 = 오답 당일 복습)
          <input className="field py-1.5 text-sm" value={intervals} onChange={(e) => setIntervals(e.target.value)} />
        </label>
        <Num label="숙달: 무힌트 자유서술 연속 정답(회)" value={draft.masteredFreeTextStreak} min={2} max={10} onChange={(v) => set({ masteredFreeTextStreak: v })} />
        <Num label="숙달 최소 점수" value={draft.masteredScore} onChange={(v) => set({ masteredScore: v })} />
        <Num label="안정 최소 점수" value={draft.stableScore} onChange={(v) => set({ stableScore: v })} />
        <Num label="안정: 연속 정답(회)" value={draft.stableStreak} min={1} max={10} onChange={(v) => set({ stableStreak: v })} />
        <Num label="취약: 이 점수 미만" value={draft.weakScore} onChange={(v) => set({ weakScore: v })} />
        <Num label="무힌트 아닌 정답의 최대 간격 단계" value={draft.nonFreeTextMaxStep} min={0} max={10} onChange={(v) => set({ nonFreeTextMaxStep: v })} />
      </div>
      <fieldset className="mt-3">
        <legend className="mb-1 text-xs font-semibold text-muted">근거별 가중치(0~1, 0이면 숙련도에 반영 안 함)</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {(Object.keys(EVIDENCE_LABELS) as EvidenceKind[]).map((k) => (
            <Num key={k} label={EVIDENCE_LABELS[k]} value={draft.weights[k]} step={0.1} min={0} max={1} onChange={(v) => setW(k, v)} />
          ))}
        </div>
        <p className="mt-1 text-xs text-muted">원문 읽기·정답 보기만으로는 숙련도가 오르지 않습니다. 검토 필요·미채점·안전 보류는 반영하지 않습니다.</p>
      </fieldset>
      {msg && (
        <div className="mt-3">
          <Notice tone={msg.tone}>{msg.text}</Notice>
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" onClick={save}>
          저장
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            resetMasterySettings(rebuildReviewItems);
            setDraft(DEFAULT_MASTERY_SETTINGS);
            setIntervals(DEFAULT_MASTERY_SETTINGS.intervalsDays.join(', '));
            setMsg({ tone: 'info', text: '초기값으로 되돌렸습니다.' });
          }}
        >
          초기값
        </button>
      </div>
    </Panel>
  );
}
