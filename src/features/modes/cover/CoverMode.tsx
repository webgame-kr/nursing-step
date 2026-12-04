import { ChevronLeft, ChevronRight, Eye, EyeOff } from 'lucide-react';
import { Fragment, useEffect, useRef } from 'react';
import { GapSeparator, NumberTag, StarButton } from '../../../components/checklist/ItemText';
import { Kbd, Segmented } from '../../../components/common/ui';
import { continuity, SELF_RATING_LABELS, type SelfRating } from '../../../engine/learning';
import { useKeyboardShortcuts } from '../../../hooks/useKeyboardShortcuts';
import { getChecklist, getChecklistItem } from '../../../repositories/database-repository';
import type { ChecklistItem } from '../../../types';
import { useSettings } from '../../settings/useSettings';
import type { ModeDefinition, ModeOptionsProps, ModeViewProps } from '../types';
import {
  COVER_SCOPE_LABELS,
  COVER_STYLE_LABELS,
  coverDefaultOptions,
  coverFinalize,
  coverInit,
  isMasked,
  maskRanges,
  rate,
  restart,
  type CoverScope,
  type CoverState,
  type CoverStyle,
} from './cover-logic';

/** 화면 순서·단축키 1·2·3: 기억 못함 → 부분 기억 → 기억함 */
const RATINGS: SelfRating[] = ['forgot', 'partial', 'remembered'];
const SHORT_RATING: Record<SelfRating, string> = { remembered: '기억함', partial: '부분 기억', forgot: '기억 못함' };

function MaskedText({ item, style, masked }: { item: ChecklistItem; style: CoverStyle; masked: boolean }) {
  const { fontSize } = useSettings();
  const text = item.originalText;
  if (!masked) {
    return (
      <p className="original-text leading-relaxed" style={{ fontSize }}>
        {text}
      </p>
    );
  }
  const ranges = maskRanges(item, style);
  if (ranges.length === 1 && ranges[0]![0] === 0 && ranges[0]![1] === text.length) {
    return (
      <p className="leading-relaxed" style={{ fontSize }}>
        <span className="masked inline-block h-[1.4em] w-full max-w-md align-middle" aria-hidden />
        <span className="sr-only">가려진 원문</span>
      </p>
    );
  }
  const out: Array<{ t: string; m: boolean }> = [];
  let at = 0;
  for (const [s, e] of ranges) {
    if (s > at) out.push({ t: text.slice(at, s), m: false });
    out.push({ t: text.slice(s, e), m: true });
    at = e;
  }
  if (at < text.length) out.push({ t: text.slice(at), m: false });
  return (
    <p className="original-text leading-relaxed" style={{ fontSize }}>
      {out.map((p, i) =>
        p.m ? (
          <span key={i} className="masked">
            {p.t}
            <span className="sr-only">(가려짐)</span>
          </span>
        ) : (
          <Fragment key={i}>{p.t}</Fragment>
        ),
      )}
    </p>
  );
}

function CoverView({ session, items, update, locked, requestSubmit }: ModeViewProps<CoverState>) {
  const st = session.modeState;
  const queueItems = st.queue.map((id) => getChecklistItem(id)).filter((i): i is ChecklistItem => !!i);
  const current = queueItems[st.pos];
  const { gapsBefore } = continuity(getChecklist(session.skillId), queueItems);
  const gaps = new Set(gapsBefore);
  const currentRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    currentRef.current?.scrollIntoView({ block: 'nearest' });
  }, [st.pos]);

  const set = (patch: Partial<CoverState>) => update((s) => ({ ...s, modeState: { ...s.modeState, ...patch } }));
  const doRate = (r: SelfRating) => {
    if (!current || !st.revealed || locked) return;
    update((s) => rate(s, current.id, r));
  };

  useKeyboardShortcuts(
    {
      Space: () => set({ revealed: !st.revealed }),
      '1': () => doRate('forgot'),
      '2': () => doRate('partial'),
      '3': () => doRate('remembered'),
      ArrowRight: () => set({ pos: Math.min(st.pos + 1, st.queue.length - 1), revealed: false }),
      ArrowLeft: () => set({ pos: Math.max(st.pos - 1, 0), revealed: false }),
    },
    st.phase === 'study' && !locked,
  );

  if (st.phase === 'summary') {
    const counts = RATINGS.map((r) => ({ r, n: st.queue.filter((id) => st.roundRatings[id] === r).length }));
    const weak = queueItems.filter((i) => st.roundRatings[i.id] === 'partial' || st.roundRatings[i.id] === 'forgot');
    return (
      <div className="mx-auto max-w-2xl">
        <h2 className="text-lg font-semibold text-brand-900">{st.round}회차 자기평가 요약</h2>
        <p className="mt-1 text-sm text-muted">스스로 평가한 결과입니다. 자동 채점 결과가 아닙니다.</p>
        <dl className="mt-4 grid grid-cols-3 gap-2">
          {counts.map(({ r, n }) => (
            <div key={r} className="rounded-lg border border-line bg-surface px-3 py-2">
              <dt className="text-xs text-muted">{SELF_RATING_LABELS[r]}</dt>
              <dd className="text-xl font-semibold tabular-nums text-brand-900">{n}</dd>
            </div>
          ))}
        </dl>
        {weak.length > 0 && (
          <div className="mt-4 rounded-lg border border-line bg-surface p-3">
            <div className="mb-2 text-sm font-semibold">다시 볼 항목</div>
            <ul className="space-y-1 text-sm">
              {weak.map((i) => (
                <li key={i.id} className="flex gap-2">
                  <span className="w-10 shrink-0 font-semibold text-brand-900">{i.number}</span>
                  <span className="text-muted">{SELF_RATING_LABELS[st.roundRatings[i.id]!]}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            className="btn"
            disabled={weak.length === 0 || locked}
            onClick={() =>
              update((s) =>
                restart(
                  s,
                  'weak',
                  items.map((i) => i.id),
                ),
              )
            }
          >
            약한 항목만 다시 ({weak.length})
          </button>
          <button
            type="button"
            className="btn"
            disabled={locked}
            onClick={() =>
              update((s) =>
                restart(
                  s,
                  'all',
                  items.map((i) => i.id),
                ),
              )
            }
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

  const curMasked = current ? isMasked(st.scope, st.pos, st.pos, st.revealed) : false;
  const prev = st.pos > 0 ? queueItems[st.pos - 1] : undefined;
  const prevMasked = prev ? isMasked(st.scope, st.pos - 1, st.pos, st.revealed) : true;
  const go = (pos: number) => set({ pos: Math.max(0, Math.min(pos, st.queue.length - 1)), revealed: false });

  return (
    <div className="mx-auto max-w-3xl pb-44 sm:pb-36">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span>
          {st.round}회차 · <b className="tabular-nums text-ink">{st.pos + 1}</b> / {st.queue.length} · 가리기: {COVER_SCOPE_LABELS[st.scope]},{' '}
          {COVER_STYLE_LABELS[st.style]}
        </span>
        <span className="hidden gap-1.5 md:flex">
          <Kbd>Space</Kbd> 펼치기 <Kbd>1</Kbd>
          <Kbd>2</Kbd>
          <Kbd>3</Kbd> 평가 <Kbd>←</Kbd>
          <Kbd>→</Kbd> 이동
        </span>
      </div>
      <div className="mb-3 h-1 overflow-hidden rounded bg-brand-50" aria-hidden>
        <div className="h-full bg-brand-600" style={{ width: `${st.queue.length === 0 ? 0 : Math.round(((st.pos + 1) / st.queue.length) * 100)}%` }} />
      </div>

      {/* 직전 행동(문맥) — 가리기 범위가 전체면 함께 가린다 */}
      {prev && (
        <div className="mb-2 rounded-md border border-line bg-surface px-3 py-2 text-sm text-muted">
          <span className="mr-2 text-xs">직전 행동</span>
          {prevMasked ? (
            <span className="text-xs">(가려짐)</span>
          ) : (
            <span className="original-text">
              {prev.number}. {prev.originalText}
            </span>
          )}
        </div>
      )}

      {/* 지금 항목 하나에 집중. 펼치기 전후로 칸 높이가 크게 바뀌지 않게 최소 높이를 둔다 */}
      {current && (
        <section aria-label="현재 항목" className="min-h-40 rounded-lg border border-brand-600 bg-surface px-4 py-4">
          <div className="flex items-start gap-3">
            {curMasked && st.style === 'no_number' ? (
              <span className="inline-flex h-7 min-w-9 items-center justify-center rounded border border-line text-sm text-muted">?</span>
            ) : (
              <NumberTag item={current} />
            )}
            <div className="min-w-0 flex-1">
              <MaskedText item={current} style={st.style} masked={curMasked} />
              {session.selfRatings[current.id] && (
                <div className="mt-2 text-xs text-muted">최근 평가: {SELF_RATING_LABELS[session.selfRatings[current.id]!]}</div>
              )}
            </div>
            <StarButton itemId={current.id} />
          </div>
        </section>
      )}

      <details className="mt-4 rounded-lg border border-line bg-surface">
        <summary className="cursor-pointer px-3 py-2.5 text-sm font-medium">전체 흐름 보기</summary>
        <ol className="divide-y divide-line border-t border-line">
          {queueItems.map((item, k) => {
            const masked = isMasked(st.scope, k, st.pos, st.revealed);
            const isCur = k === st.pos;
            const showNumber = !(masked && st.style === 'no_number');
            return (
              <Fragment key={item.id}>
                {gaps.has(k) && (
                  <li aria-hidden className="px-3">
                    <GapSeparator />
                  </li>
                )}
                <li ref={isCur ? currentRef : undefined} aria-current={isCur ? 'step' : undefined} className={`px-3 py-2 ${isCur ? 'bg-brand-50' : ''}`}>
                  <button type="button" className="flex w-full items-start gap-3 text-left" onClick={() => go(k)} disabled={locked}>
                    {showNumber ? (
                      <NumberTag item={item} />
                    ) : (
                      <span className="inline-flex h-7 min-w-9 items-center justify-center rounded border border-line text-sm text-muted">?</span>
                    )}
                    <span className="min-w-0 flex-1">
                      <MaskedText item={item} style={st.style} masked={masked} />
                    </span>
                  </button>
                </li>
              </Fragment>
            );
          })}
        </ol>
      </details>

      {/* 아래 고정 조작판(모바일 엄지 위치) */}
      <div className="pb-safe fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface px-4 py-3">
        <div className="mx-auto grid max-w-3xl gap-2 sm:flex sm:items-center">
          <div className="flex items-center gap-2">
            <button type="button" className="btn btn-icon" aria-label="이전 항목" disabled={st.pos === 0} onClick={() => go(st.pos - 1)}>
              <ChevronLeft size={18} aria-hidden />
            </button>
            <button
              type="button"
              className="btn btn-primary flex-1 sm:min-w-36"
              disabled={locked}
              onClick={() => set({ revealed: !st.revealed })}
              aria-pressed={st.revealed}
            >
              {st.revealed ? <EyeOff size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
              {st.revealed ? '다시 가리기' : '정답 보기'} <Kbd>Space</Kbd>
            </button>
            <button type="button" className="btn btn-icon" aria-label="다음 항목" disabled={st.pos >= st.queue.length - 1} onClick={() => go(st.pos + 1)}>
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
                <span className="text-xs text-muted">{i + 1}</span> {SHORT_RATING[r]}
              </button>
            ))}
          </div>
        </div>
        <p className="mx-auto mt-1 max-w-3xl text-xs text-muted">
          {st.revealed ? '원문과 비교해 스스로 평가하면 다음 항목으로 넘어갑니다.' : '먼저 떠올린 뒤 정답을 펼쳐 비교하세요.'}
        </p>
      </div>
    </div>
  );
}

function CoverOptions({ value, onChange }: ModeOptionsProps) {
  return (
    <div className="space-y-3">
      <div>
        <div className="mb-1 text-xs text-muted">가리는 범위</div>
        <Segmented
          name="가리는 범위"
          value={(value.scope as CoverScope) ?? 'current'}
          onChange={(v) => onChange({ ...value, scope: v })}
          options={(Object.keys(COVER_SCOPE_LABELS) as CoverScope[]).map((k) => ({ value: k, label: COVER_SCOPE_LABELS[k] }))}
        />
      </div>
      <div>
        <div className="mb-1 text-xs text-muted">가리는 방식</div>
        <Segmented
          name="가리는 방식"
          value={(value.style as CoverStyle) ?? 'full'}
          onChange={(v) => onChange({ ...value, style: v })}
          options={(Object.keys(COVER_STYLE_LABELS) as CoverStyle[]).map((k) => ({ value: k, label: COVER_STYLE_LABELS[k] }))}
        />
      </div>
    </div>
  );
}

export const coverMode: ModeDefinition<CoverState> = {
  mode: 'cover',
  defaultOptions: coverDefaultOptions,
  init: coverInit,
  finalize: coverFinalize,
  View: CoverView,
  Options: CoverOptions,
  submitLabel: '결과 저장',
  allowPartialSubmit: true,
};
