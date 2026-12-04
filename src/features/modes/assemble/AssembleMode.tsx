import { useDisplayText } from '../../../components/checklist/display-policy';
import { ArrowDown, ArrowUp, Check, Plus, Redo2, RotateCcw, Search, Undo2, X } from 'lucide-react';
import { useMemo, useState, type DragEvent } from 'react';
import { ConfirmDialog, Kbd, Notice } from '../../../components/common/ui';
import { moveCard, placeCard, remainingCounts, removeAt, searchCards, type CardGroup } from '../../../engine/learning';
import { useKeyboardShortcuts } from '../../../hooks/useKeyboardShortcuts';
import type { ModeDefinition, ModeOptionsProps, ModeViewProps } from '../types';
import {
  applyPlaced,
  assembleDefaultOptions,
  assembleFinalize,
  assembleInit,
  groupsOf,
  positionChecks,
  redoState,
  resetState,
  undoState,
  type AssembleState,
} from './logic';

const DRAG_CARD = 'application/x-ns-card';
const DRAG_ROW = 'application/x-ns-row';

function AssembleView({ session, items, update, locked, requestSubmit }: ModeViewProps<AssembleState>) {
  const show = useDisplayText();
  const st = session.modeState;
  const groups = useMemo(() => groupsOf(items, session.seed), [items, session.seed]);
  const byKey = useMemo(() => new Map(groups.map((g) => [g.actionKey, g])), [groups]);
  const exam = session.difficulty === 'exam';
  const hideCorrectness = exam || st.options.hideCorrectness;
  const [query, setQuery] = useState('');
  const [insertAt, setInsertAt] = useState<number | null>(null);
  const [tab, setTab] = useState<'cards' | 'order'>('cards');
  const [confirmReset, setConfirmReset] = useState(false);
  const [checks, setChecks] = useState<boolean[] | null>(null);
  /** 방금 넣은 자리(표시용) */
  const [justAdded, setJustAdded] = useState<number | null>(null);

  const remaining = remainingCounts(groups, st.placed);
  const remainingTotal = [...remaining.values()].reduce((a, b) => a + b, 0);
  const shown = searchCards(groups, query);

  const change = (fn: (s: AssembleState) => AssembleState) => {
    if (locked) return;
    setChecks(null);
    setJustAdded(null);
    update((s) => ({ ...s, modeState: fn(s.modeState) }));
  };
  const setPlaced = (next: string[]) => change((s) => applyPlaced(s, next));

  const add = (key: string, at = insertAt ?? undefined) => {
    if ((remaining.get(key) ?? 0) <= 0) return;
    setPlaced(placeCard(groups, st.placed, key, at));
    setJustAdded(at ?? st.placed.length);
    if (insertAt !== null) setInsertAt(insertAt + 1);
  };

  useKeyboardShortcuts({ 'Ctrl+Enter': () => !locked && requestSubmit() }, !locked);

  const onDropAt = (e: DragEvent, at: number) => {
    e.preventDefault();
    if (locked) return;
    const card = e.dataTransfer.getData(DRAG_CARD);
    const row = e.dataTransfer.getData(DRAG_ROW);
    if (card) setPlaced(placeCard(groups, st.placed, card, at));
    else if (row !== '') {
      const from = Number(row);
      setPlaced(moveCard(st.placed, from, from < at ? at - 1 : at));
    }
  };
  const allowDrop = (e: DragEvent) => {
    if (!locked) e.preventDefault();
  };

  const deck = (
    <section aria-label="섞인 행동 카드" className="min-w-0">
      <div className="mb-2 flex items-center gap-2">
        <label className="relative flex-1">
          <span className="sr-only">카드 검색</span>
          <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <input className="field pl-8 text-sm" placeholder="카드 검색" value={query} onChange={(e) => setQuery(e.target.value)} disabled={locked} />
        </label>
      </div>
      <p className="mb-2 text-xs text-muted">
        남은 카드 {remainingTotal}장{insertAt !== null ? ` · ${insertAt + 1}번째 자리에 넣는 중` : ' · 누르면 맨 뒤에 넣음'}
      </p>
      <p className="sr-only" aria-live="polite">
        {justAdded !== null ? `${justAdded + 1}번째 자리에 넣었습니다` : ''}
      </p>
      <ul className="space-y-1.5">
        {shown.map((g) => (
          <DeckCard
            key={g.actionKey}
            group={g}
            left={remaining.get(g.actionKey) ?? 0}
            minimal={st.options.minimalHint}
            locked={locked}
            onAdd={() => add(g.actionKey)}
          />
        ))}
        {shown.length === 0 && <li className="text-sm text-muted">검색 결과가 없습니다.</li>}
      </ul>
    </section>
  );

  const order = (
    <section aria-label="내가 놓은 순서" className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <button type="button" className="btn btn-sm" onClick={() => change(undoState)} disabled={locked || st.past.length === 0}>
          <Undo2 size={14} aria-hidden /> 실행 취소
        </button>
        <button type="button" className="btn btn-sm" onClick={() => change(redoState)} disabled={locked || st.future.length === 0}>
          <Redo2 size={14} aria-hidden /> 다시 실행
        </button>
        <button type="button" className="btn btn-sm" onClick={() => setConfirmReset(true)} disabled={locked || st.placed.length === 0}>
          <RotateCcw size={14} aria-hidden /> 처음부터
        </button>
        {!hideCorrectness && (
          <button
            type="button"
            className="btn btn-sm"
            disabled={locked || st.placed.length === 0}
            onClick={() => {
              setChecks(positionChecks(items, st.placed));
              update((s) => ({ ...s, modeState: { ...s.modeState, checks: s.modeState.checks + 1 } }));
            }}
          >
            <Check size={14} aria-hidden /> 중간 확인
          </button>
        )}
      </div>
      {checks && (
        <p className="mb-2 text-xs text-muted" role="status">
          중간 확인: {checks.filter(Boolean).length} / {checks.length} 자리 맞음 (제출 전 참고용)
        </p>
      )}
      <ol className="space-y-1">
        <InsertSlot index={0} active={insertAt === 0} locked={locked} onPick={setInsertAt} onDrop={onDropAt} allowDrop={allowDrop} />
        {st.placed.map((key, i) => {
          const g = byKey.get(key);
          const mark = checks?.[i];
          return (
            <li key={`${key}-${i}`} className="list-none">
              <div
                draggable={!locked}
                onDragStart={(e) => e.dataTransfer.setData(DRAG_ROW, String(i))}
                onDragOver={allowDrop}
                onDrop={(e) => onDropAt(e, i)}
                className={`flex items-start gap-2 rounded-md border px-2.5 py-2 ${justAdded === i ? 'anim-in border-brand-600 bg-brand-50' : 'border-line bg-surface'}`}
              >
                <span className="mt-0.5 w-7 shrink-0 text-right text-sm font-semibold tabular-nums text-brand-900">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  {(justAdded === i && mark === undefined) || mark !== undefined ? (
                    <div className="mb-0.5">
                      {justAdded === i && mark === undefined && <span className="text-xs font-semibold text-brand-700">방금 넣음</span>}
                      {mark !== undefined && (
                        <span className={`inline-flex items-center gap-0.5 text-xs font-semibold ${mark ? 'text-brand-700' : 'text-danger-700'}`}>
                          {mark ? <Check size={13} aria-hidden /> : <X size={13} aria-hidden />}
                          {mark ? '맞음' : '다름'}
                        </span>
                      )}
                    </div>
                  ) : null}
                  <p className="original-text text-sm leading-relaxed">{show(g?.text ?? '')}</p>
                </div>
                <div className="grid shrink-0 grid-cols-1 gap-0.5 sm:grid-cols-3">
                  <button
                    type="button"
                    className="btn btn-icon btn-sm"
                    aria-label={`${i + 1}번째 위로`}
                    disabled={locked || i === 0}
                    onClick={() => setPlaced(moveCard(st.placed, i, i - 1))}
                  >
                    <ArrowUp size={14} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="btn btn-icon btn-sm"
                    aria-label={`${i + 1}번째 아래로`}
                    disabled={locked || i === st.placed.length - 1}
                    onClick={() => setPlaced(moveCard(st.placed, i, i + 1))}
                  >
                    <ArrowDown size={14} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="btn btn-icon btn-sm"
                    aria-label={`${i + 1}번째 빼기`}
                    disabled={locked}
                    onClick={() => {
                      setPlaced(removeAt(st.placed, i));
                      if (insertAt !== null && insertAt > i) setInsertAt(insertAt - 1);
                    }}
                  >
                    <X size={14} aria-hidden />
                  </button>
                </div>
              </div>
              <InsertSlot index={i + 1} active={insertAt === i + 1} locked={locked} onPick={setInsertAt} onDrop={onDropAt} allowDrop={allowDrop} />
            </li>
          );
        })}
      </ol>
      {st.placed.length === 0 && <p className="mt-2 text-sm text-muted">카드를 눌러 순서대로 놓으세요.</p>}
      {insertAt !== null && (
        <button type="button" className="btn btn-sm mt-2" onClick={() => setInsertAt(null)}>
          맨 뒤에 넣기로 돌아가기
        </button>
      )}
    </section>
  );

  return (
    <div className="space-y-3">
      {exam && <Notice>실전 조립입니다. 제출 전에는 맞는지 보여주지 않습니다.</Notice>}
      <p className="text-xs text-muted">
        같은 문구의 행동은 카드 한 장에 남은 개수로 표시합니다. 번호는 보이지 않습니다. <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> 제출
      </p>

      {/* 모바일: 탭 */}
      <div className="md:hidden">
        <div role="tablist" aria-label="조립 화면" className="sticky top-0 z-10 mb-3 grid grid-cols-2 gap-1 rounded-md border border-line bg-surface p-1">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'cards'}
            className={`rounded px-3 py-2 text-sm ${tab === 'cards' ? 'bg-brand-900 font-semibold text-white' : ''}`}
            onClick={() => setTab('cards')}
          >
            행동 목록 ({remainingTotal})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'order'}
            className={`rounded px-3 py-2 text-sm ${tab === 'order' ? 'bg-brand-900 font-semibold text-white' : ''}`}
            onClick={() => setTab('order')}
          >
            나의 순서 ({st.placed.length})
          </button>
        </div>
        {tab === 'cards' ? deck : order}
      </div>

      {/* PC: 두 칸 */}
      <div className="hidden gap-5 md:grid md:grid-cols-2">
        <div className="max-h-[75vh] overflow-y-auto pr-1">{deck}</div>
        <div className="max-h-[75vh] overflow-y-auto pr-1">{order}</div>
      </div>

      {!st.options.allowPartial && remainingTotal > 0 && (
        <p className="text-xs text-muted">카드를 모두 놓아야 제출할 수 있도록 설정했습니다(남은 카드 {remainingTotal}장).</p>
      )}

      <ConfirmDialog
        open={confirmReset}
        title="처음부터 다시 놓을까요?"
        confirmLabel="모두 빼기"
        onCancel={() => setConfirmReset(false)}
        onConfirm={() => {
          setConfirmReset(false);
          setInsertAt(null);
          change(resetState);
        }}
      >
        놓은 카드를 모두 뺍니다. 실행 취소로 되돌릴 수 있습니다.
      </ConfirmDialog>
    </div>
  );
}

function DeckCard({ group, left, minimal, locked, onAdd }: { group: CardGroup; left: number; minimal: boolean; locked: boolean; onAdd: () => void }) {
  const show = useDisplayText();
  const used = left <= 0;
  return (
    <li className="list-none">
      <button
        type="button"
        draggable={!locked && !used}
        onDragStart={(e) => e.dataTransfer.setData(DRAG_CARD, group.actionKey)}
        className={`choice text-sm ${used ? 'opacity-45' : ''}`}
        disabled={locked || used}
        onClick={onAdd}
        aria-label={`${used ? '다 씀: ' : '넣기: '}${show(group.text)}`}
      >
        <Plus size={15} className="mt-0.5 shrink-0 text-brand-600" aria-hidden />
        <span className="original-text min-w-0 flex-1 leading-relaxed">{show(group.text)}</span>
        {!minimal && group.itemIds.length > 1 && <span className="shrink-0 text-xs font-semibold text-brand-700">×{left} 남음</span>}
        {used && <span className="shrink-0 text-xs text-muted">다 씀</span>}
      </button>
    </li>
  );
}

function InsertSlot({
  index,
  active,
  locked,
  onPick,
  onDrop,
  allowDrop,
}: {
  index: number;
  active: boolean;
  locked: boolean;
  onPick: (i: number | null) => void;
  onDrop: (e: DragEvent, at: number) => void;
  allowDrop: (e: DragEvent) => void;
}) {
  return (
    <div onDragOver={allowDrop} onDrop={(e) => onDrop(e, index)} className="list-none py-0.5">
      <button
        type="button"
        disabled={locked}
        onClick={() => onPick(active ? null : index)}
        aria-pressed={active}
        className={`tap flex w-full items-center gap-2 rounded px-1 text-[11px] ${active ? 'font-semibold text-brand-900' : 'text-transparent hover:text-muted focus-visible:text-muted'}`}
      >
        <span className={`h-px flex-1 ${active ? 'border-t-2 border-brand-600' : 'border-t border-dashed border-line'}`} />
        {active ? '여기에 넣는 중' : '여기에 넣기'}
        <span className={`h-px flex-1 ${active ? 'border-t-2 border-brand-600' : 'border-t border-dashed border-line'}`} />
      </button>
    </div>
  );
}

function AssembleOptionsView({ difficulty, value, onChange }: ModeOptionsProps) {
  const exam = difficulty === 'exam';
  const box = (key: string, label: string, disabled = false, forced?: boolean) => (
    <label className={`flex items-center gap-2 text-sm ${disabled ? 'text-muted' : ''}`}>
      <input
        type="checkbox"
        className="size-4 accent-brand-900"
        disabled={disabled}
        checked={forced ?? value[key] === true}
        onChange={(e) => onChange({ ...value, [key]: e.target.checked })}
      />
      {label}
    </label>
  );
  return (
    <div className="space-y-2">
      {box('hideCorrectness', exam ? '정답 여부 숨김(실전은 항상 숨김)' : '정답 여부 숨김(중간 확인 끄기)', exam, exam ? true : undefined)}
      {box('minimalHint', '최소 힌트(같은 카드의 남은 개수 숨김)')}
      {box('allowPartial', '일부만 놓아도 제출 허용')}
      <p className="text-xs text-muted">카드에는 원본 번호를 보이지 않습니다.</p>
    </div>
  );
}

export const assembleMode: ModeDefinition<AssembleState> = {
  mode: 'assemble',
  defaultOptions: assembleDefaultOptions,
  init: assembleInit,
  finalize: assembleFinalize,
  View: AssembleView,
  Options: AssembleOptionsView,
  allowPartialSubmit: true,
  canSubmit: (session, items) => {
    if (session.modeState.options.allowPartial) return true;
    const left = items.length - session.modeState.placed.length;
    return left > 0 ? `카드를 모두 놓아야 제출할 수 있습니다(남은 카드 ${left}장).` : true;
  },
};
