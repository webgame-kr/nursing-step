import { Eye, Send } from 'lucide-react';
import { Badge } from '../../../components/common/Badge';
import { AutosaveIndicator } from '../../../components/common/states';
import { Notice } from '../../../components/common/ui';
import { getEMRField, getEMRScenario, getEMRSource } from '../../../engine/emr';
import { SELF_RATING_LABELS, type SelfRating } from '../../../engine/learning';
import { EmrReference } from '../../emr/EmrReference';
import { ScenarioPanel } from '../../emr/ScenarioPanel';
import { useSettings } from '../../settings/useSettings';
import type { ModeViewProps } from '../types';
import { emrCoverRate, emrCoverRestart, type EmrCaseState, type EmrCoverState, type EmrRecallState, type EmrReferenceState } from './logic';

/**
 * EMR 모드 화면. C·D(시험)는 빈 입력란 하나만 둔다:
 * 기록 항목 이름·개수·개별 입력칸·체크박스·정답 키워드·실시간 누락 표시·자동완성을 보이지 않는다.
 * Enter는 줄바꿈이다(제출은 머리말 버튼 또는 Ctrl+Enter, 한글 조합 중에는 무시).
 */

// ── A 원문 학습 ──
export function EmrReferenceView({ session }: ModeViewProps<EmrReferenceState>) {
  return (
    <div className="mx-auto max-w-3xl">
      <EmrReference skillId={session.skillId} />
    </div>
  );
}

// ── B 가리기 암기 ──
const RATINGS: SelfRating[] = ['remembered', 'partial', 'forgot'];
const SHORT: Record<SelfRating, string> = { remembered: '기억함', partial: '부분 기억', forgot: '기억 못함' };

export function EmrCoverView({ session, update, locked, requestSubmit }: ModeViewProps<EmrCoverState>) {
  const st = session.modeState;
  const name = getEMRSource(session.skillId).skillName;
  const set = (patch: Partial<EmrCoverState>) => update((s) => ({ ...s, modeState: { ...s.modeState, ...patch } }));

  if (st.phase === 'recall') {
    return (
      <div className="mx-auto max-w-2xl space-y-3">
        <h2 className="text-lg font-semibold text-brand-900">
          {st.round === 1 ? `${name} — EMR에 무엇을 기록해야 하나요?` : `${st.round}회차 — 기억하지 못한 항목을 다시 떠올려 보세요`}
        </h2>
        <p className="text-sm text-muted">기록 항목과 개수는 가려져 있습니다. 떠올린 뒤 정답 공개를 누르세요.</p>
        <textarea
          aria-label="떠올린 기록 항목 메모(채점하지 않음)"
          className="field min-h-40"
          placeholder="떠올린 것을 적어 봐도 됩니다(채점하지 않음)"
          autoComplete="off"
          spellCheck={false}
          value={st.scratch}
          disabled={locked}
          onChange={(e) => set({ scratch: e.target.value })}
        />
        <button type="button" className="btn btn-primary" disabled={locked} onClick={() => set({ phase: 'revealed' })}>
          <Eye size={16} aria-hidden /> 정답 공개
        </button>
      </div>
    );
  }

  if (st.phase === 'revealed') {
    const rated = st.queue.filter((id) => st.roundRatings[id]).length;
    return (
      <div className="mx-auto max-w-2xl space-y-3">
        <h2 className="text-lg font-semibold text-brand-900">{name} EMR 기록 항목</h2>
        <p className="text-sm text-muted">항목마다 스스로 평가하세요. 자동 채점이 아닙니다.</p>
        {st.scratch.trim() && (
          <div className="rounded-lg border border-line bg-surface p-3 text-sm">
            <div className="mb-1 text-xs text-muted">내가 떠올린 메모</div>
            <p className="whitespace-pre-wrap break-words">{st.scratch}</p>
          </div>
        )}
        <ul className="space-y-2">
          {st.queue.map((id) => {
            const f = getEMRField(id);
            const cur = st.roundRatings[id];
            return (
              <li key={id} className="rounded-lg border border-line bg-surface p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <span className="text-[15px] font-medium text-ink">{f?.label ?? id}</span>
                  {f?.conditional && <Badge tone="warn">조건부</Badge>}
                </div>
                <div className="grid grid-cols-3 gap-2" role="group" aria-label={`${f?.label ?? id} 자기평가`}>
                  {RATINGS.map((r) => (
                    <button
                      key={r}
                      type="button"
                      className={`btn min-w-0 whitespace-normal px-1.5 text-[13px] leading-tight ${cur === r ? 'border-brand-900 bg-brand-900 text-white' : ''}`}
                      aria-pressed={cur === r}
                      disabled={locked}
                      onClick={() => update((s) => emrCoverRate(s, id, r))}
                    >
                      {SHORT[r]}
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
        <button type="button" className="btn btn-primary" disabled={locked || rated < st.queue.length} onClick={() => set({ phase: 'summary' })}>
          평가 마침 ({rated}/{st.queue.length})
        </button>
      </div>
    );
  }

  const weak = st.queue.filter((id) => st.roundRatings[id] === 'partial' || st.roundRatings[id] === 'forgot');
  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <h2 className="text-lg font-semibold text-brand-900">{st.round}회차 자기평가 요약</h2>
      <p className="text-sm text-muted">스스로 평가한 결과입니다. 자동 채점 결과와 섞지 않습니다.</p>
      <dl className="grid grid-cols-3 gap-2">
        {RATINGS.map((r) => (
          <div key={r} className="rounded-lg border border-line bg-surface px-3 py-2">
            <dt className="text-xs text-muted">{SELF_RATING_LABELS[r]}</dt>
            <dd className="text-xl font-semibold tabular-nums text-brand-900">{st.queue.filter((id) => st.roundRatings[id] === r).length}</dd>
          </div>
        ))}
      </dl>
      {weak.length > 0 && (
        <ul className="rounded-lg border border-line bg-surface p-3 text-sm">
          {weak.map((id) => (
            <li key={id}>
              {getEMRField(id)?.label ?? id} — <span className="text-muted">{SELF_RATING_LABELS[st.roundRatings[id]!]}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" disabled={locked || weak.length === 0} onClick={() => update((s) => emrCoverRestart(s, 'weak'))}>
          기억 못한 항목만 다시 ({weak.length})
        </button>
        <button type="button" className="btn" disabled={locked} onClick={() => update((s) => emrCoverRestart(s, 'all'))}>
          전체 다시
        </button>
        <button type="button" className="btn btn-primary" onClick={requestSubmit}>
          결과 저장
        </button>
      </div>
    </div>
  );
}

// ── 공통: 빈 자유서술 입력란 하나 ──
function FreeTextArea({
  label,
  value,
  onChange,
  disabled,
  minHeight,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
  minHeight: string;
}) {
  const { fontSize } = useSettings();
  return (
    <textarea
      aria-label={label}
      className={`field ${minHeight}`}
      style={{ fontSize }}
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

// ── C 무힌트 기록 항목 쓰기 ──
export function EmrRecallView({ session, update, locked, embeddedInExam }: ModeViewProps<EmrRecallState>) {
  const name = getEMRSource(session.skillId).skillName;
  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <h2 className="text-lg font-semibold leading-snug text-brand-900">{name} 시행 후 EMR에 기록해야 하는 항목을 모두 작성하시오.</h2>
      <p className="text-sm text-muted">쉼표·줄바꿈·문장·번호 목록 모두 쓸 수 있습니다.{embeddedInExam ? '' : ' 제출 전에는 채점 결과를 보이지 않습니다.'}</p>
      <FreeTextArea
        label="EMR 기록 항목 답안"
        value={session.modeState.text}
        disabled={locked}
        minHeight="min-h-[45vh]"
        onChange={(text) => update((s) => ({ ...s, modeState: { ...s.modeState, text } }))}
      />
      <AutosaveIndicator />
    </div>
  );
}

// ── D 사례 기반 작성 ──
/**
 * PC: 왼쪽에 사례(고정), 오른쪽에 Nursing Note 하나. 모바일: 사례(펼침)를 위에, 기록란을 아래에.
 * 기록란은 하나뿐이다(약명·용량·시간 등 항목별 입력칸 없음).
 */
export function EmrCaseView({ session, update, locked, requestSubmit, embeddedInExam }: ModeViewProps<EmrCaseState>) {
  const sc = session.modeState.scenarioId ? getEMRScenario(session.modeState.scenarioId) : undefined;
  if (!sc) {
    return (
      <div className="mx-auto max-w-2xl">
        <Notice tone="warn">이 실습에는 사례가 없어 사례 기반 EMR 작성을 할 수 없습니다. 기록 항목 암기 시험을 이용하세요.</Notice>
      </div>
    );
  }
  return (
    <div className="mx-auto grid max-w-6xl items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto">
        <ScenarioPanel scenario={sc} />
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-brand-900">Nursing Note</h2>
          <AutosaveIndicator />
        </div>
        <p className="text-sm text-muted">사례에서 실제로 한 일과 관찰한 내용을 기록하세요.</p>
        <FreeTextArea
          label="Nursing Note 기록"
          value={session.modeState.text}
          disabled={locked}
          minHeight="min-h-[40vh] lg:min-h-[55vh]"
          onChange={(text) => update((s) => ({ ...s, modeState: { ...s.modeState, text } }))}
        />
        {!embeddedInExam && (
          <div className="flex justify-end">
            <button type="button" className="btn btn-primary" onClick={requestSubmit}>
              <Send size={15} aria-hidden /> 기록 제출
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
