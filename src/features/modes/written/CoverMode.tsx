import { ChevronLeft, ChevronRight, Eye, EyeOff } from 'lucide-react';
import { Kbd, Notice } from '../../../components/common/ui';
import { StarButton } from '../../../components/checklist/ItemText';
import { SELF_RATING_LABELS, type SelfRating, type StudySession } from '../../../engine/learning';
import { useKeyboardShortcuts } from '../../../hooks/useKeyboardShortcuts';
import { getWrittenTopicById } from '../../../repositories/database-repository';
import { useSettings } from '../../settings/useSettings';
import type { ModeDefinition, ModeViewProps } from '../types';
import { coverWFinalize, coverWInit, questionsOf, type CoverWState } from './logic';
import { ExcludedList, QuestionHead } from './WriteMode';

/**
 * 수기 B 가리기 암기. 문제를 보고 떠올린 뒤 원문을 펼쳐 비교하고 스스로 평가한다.
 * 자기평가는 자동 채점이 아니며 결과에서도 따로 둔다(selfRatings).
 */

const RATINGS: SelfRating[] = ['remembered', 'partial', 'forgot'];
const SHORT: Record<SelfRating, string> = { remembered: '기억함', partial: '부분 기억', forgot: '기억 못함' };

function rate(s: StudySession<CoverWState>, itemId: string, questionId: string, r: SelfRating): StudySession<CoverWState> {
  const st = s.modeState;
  const roundRatings = { ...st.roundRatings, [questionId]: r };
  const last = st.pos >= st.queue.length - 1;
  return {
    ...s,
    selfRatings: { ...s.selfRatings, [itemId]: r },
    updatedAt: new Date().toISOString(),
    modeState: { ...st, roundRatings, revealed: false, pos: last ? st.pos : st.pos + 1, phase: last ? 'summary' : 'study' },
  };
}

function CoverView({ session, update, locked, requestSubmit }: ModeViewProps<CoverWState>) {
  const { fontSize } = useSettings();
  const st = session.modeState;
  const all = questionsOf(st);
  const queue = st.queue.map((id) => all.find((q) => q.questionId === id)).filter((q): q is NonNullable<typeof q> => !!q);
  const q = queue[st.pos];
  const set = (patch: Partial<CoverWState>) => update((s) => ({ ...s, modeState: { ...s.modeState, ...patch } }));
  const doRate = (r: SelfRating) => {
    if (!q || !st.revealed || locked) return;
    update((s) => rate(s, q.itemId, q.questionId, r));
  };
  useKeyboardShortcuts(
    {
      Space: () => set({ revealed: !st.revealed }),
      '1': () => doRate('remembered'),
      '2': () => doRate('partial'),
      '3': () => doRate('forgot'),
      ArrowRight: () => set({ pos: Math.min(st.pos + 1, st.queue.length - 1), revealed: false }),
      ArrowLeft: () => set({ pos: Math.max(st.pos - 1, 0), revealed: false }),
    },
    st.phase === 'study' && !locked,
  );

  if (all.length === 0) {
    return (
      <div className="mx-auto max-w-2xl space-y-3">
        <Notice tone="warn">이 범위에 가리기 학습을 할 수 있는 주제가 없습니다.</Notice>
        {st.excluded.length > 0 && <ExcludedList excluded={st.excluded} />}
      </div>
    );
  }

  if (st.phase === 'summary') {
    const weak = queue.filter((x) => st.roundRatings[x.questionId] && st.roundRatings[x.questionId] !== 'remembered');
    return (
      <div className="mx-auto max-w-2xl">
        <h2 className="text-lg font-semibold text-brand-900">{st.round}회차 자기평가 요약</h2>
        <p className="mt-1 text-sm text-muted">스스로 평가한 결과입니다. 자동 채점 결과가 아닙니다.</p>
        <dl className="mt-4 grid grid-cols-3 gap-2">
          {RATINGS.map((r) => (
            <div key={r} className="rounded-lg border border-line bg-surface px-3 py-2">
              <dt className="text-xs text-muted">{SELF_RATING_LABELS[r]}</dt>
              <dd className="text-xl font-semibold tabular-nums text-brand-900">{queue.filter((x) => st.roundRatings[x.questionId] === r).length}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn"
            disabled={weak.length === 0 || locked}
            onClick={() => set({ queue: weak.map((x) => x.questionId), pos: 0, revealed: false, phase: 'study', round: st.round + 1, roundRatings: {} })}
          >
            약한 주제만 다시 ({weak.length})
          </button>
          <button
            type="button"
            className="btn"
            disabled={locked}
            onClick={() => set({ queue: st.questionIds, pos: 0, revealed: false, phase: 'study', round: st.round + 1, roundRatings: {} })}
          >
            전체 다시
          </button>
          <button type="button" className="btn btn-primary" onClick={requestSubmit}>
            결과 저장
          </button>
        </div>
      </div>
    );
  }

  if (!q) return null;
  return (
    <div className="mx-auto max-w-3xl space-y-4 pb-40">
      <div className="flex items-start justify-between gap-2">
        <QuestionHead q={q} index={st.pos} total={queue.length} />
        <StarButton itemId={q.itemId} />
      </div>
      <div className="rounded-lg border border-line bg-surface p-4">
        {st.revealed ? (
          <p className="original-text whitespace-pre-line leading-relaxed" style={{ fontSize }}>
            <OriginalOf topicId={q.topicId} />
          </p>
        ) : (
          <p className="text-sm text-muted">떠올린 뒤 펼쳐서 자료집 원문과 비교하세요. (정답 항목 수는 보이지 않습니다)</p>
        )}
      </div>
      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface px-4 py-3">
        <div className="mx-auto grid max-w-3xl gap-2 sm:flex sm:items-center">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn btn-icon"
              aria-label="이전 주제"
              disabled={st.pos === 0}
              onClick={() => set({ pos: st.pos - 1, revealed: false })}
            >
              <ChevronLeft size={18} aria-hidden />
            </button>
            <button type="button" className="btn flex-1" disabled={locked} aria-pressed={st.revealed} onClick={() => set({ revealed: !st.revealed })}>
              {st.revealed ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
              {st.revealed ? '다시 가리기' : '원문 펼치기'} <Kbd>Space</Kbd>
            </button>
            <button
              type="button"
              className="btn btn-icon"
              aria-label="다음 주제"
              disabled={st.pos >= queue.length - 1}
              onClick={() => set({ pos: st.pos + 1, revealed: false })}
            >
              <ChevronRight size={18} aria-hidden />
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 sm:ml-auto sm:flex" role="group" aria-label="자기평가">
            {RATINGS.map((r, i) => (
              <button
                key={r}
                type="button"
                className="btn min-w-0 whitespace-normal px-1.5 text-[13px] leading-tight"
                disabled={!st.revealed || locked}
                onClick={() => doRate(r)}
              >
                <span className="text-xs text-muted">{i + 1}</span> {SHORT[r]}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** 자료집 원문 그대로(요약·수정 없음) */
function OriginalOf({ topicId }: { topicId: string }) {
  return <>{getWrittenTopicById(topicId)?.originalText ?? ''}</>;
}

export const writtenCoverMode: ModeDefinition<CoverWState> = {
  mode: 'w_cover',
  defaultOptions: () => ({}),
  init: coverWInit,
  finalize: (s) => coverWFinalize(s),
  View: CoverView,
  submitLabel: '결과 저장',
  allowPartialSubmit: true,
};
