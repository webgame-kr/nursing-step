import { useDisplayText } from '../../../components/checklist/display-policy';
import { Check, ChevronLeft, ChevronRight, Search, Undo2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { OriginalText } from '../../../components/checklist/ItemText';
import { Kbd, Notice, Segmented } from '../../../components/common/ui';
import { buildNextChoiceQuestion, recordAttempt, searchCards } from '../../../engine/learning';
import { useKeyboardShortcuts } from '../../../hooks/useKeyboardShortcuts';
import { useSettings } from '../../settings/useSettings';
import { gradingContextOf, type ModeDefinition, type ModeOptionsProps, type ModeViewProps } from '../types';
import {
  attemptsOf,
  boardOf,
  isCorrectChoice,
  isSolved,
  nextChoiceDefaultOptions,
  nextChoiceFinalize,
  nextChoiceInit,
  previousOriginal,
  questionKeyOf,
  type NextChoiceState,
} from './next-choice-logic';

function LearningView({ session, items, update, locked, requestSubmit }: ModeViewProps<NextChoiceState>) {
  const show = useDisplayText();
  const st = session.modeState;
  const { fontSize } = useSettings();
  const target = items[st.pos];
  const ctx = gradingContextOf(session);
  const q = useMemo(
    () => (target ? buildNextChoiceQuestion(target, st.optionCount, session.seed, ctx) : null),
    [target?.id, st.optionCount, session.seed], // eslint-disable-line react-hooks/exhaustive-deps
  );
  if (!target || !q) return <p className="text-sm text-muted">문제가 없습니다.</p>;

  const atts = attemptsOf(session, target.id);
  const wrongIds = new Set(atts.filter((a) => a.correct === false).map((a) => a.answer));
  const solved = isSolved(session, target.id);
  const prev = previousOriginal(target);
  const prevInRange = st.pos > 0 && items[st.pos - 1]?.id === prev?.id;
  const answeredCount = items.filter((i) => attemptsOf(session, i.id).length > 0).length;

  const go = (pos: number) => update((s) => ({ ...s, currentIndex: pos, modeState: { ...s.modeState, pos } }));
  const choose = (idx: number) => {
    const opt = q.options[idx];
    if (!opt || solved || locked || wrongIds.has(opt.text)) return;
    const ok = isCorrectChoice(target.id, opt.itemId);
    update((s) => recordAttempt(s, questionKeyOf(target.id), target.id, opt.text, ok));
  };
  const next = () => {
    if (st.pos < items.length - 1) go(st.pos + 1);
    else requestSubmit();
  };

  useKeyboardShortcuts(
    {
      ...Object.fromEntries(q.options.map((_, i) => [String(i + 1), () => choose(i)])),
      ArrowRight: () => st.pos < items.length - 1 && go(st.pos + 1),
      ArrowLeft: () => st.pos > 0 && go(st.pos - 1),
      Enter: () => solved && next(),
    },
    !locked,
  );

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
        <span>
          {st.pos + 1} / {items.length}번째 행동 · 답한 문제 {answeredCount}
        </span>
        <span className="hidden gap-1 md:flex">
          <Kbd>1</Kbd>~<Kbd>{q.options.length}</Kbd> 고르기 <Kbd>Enter</Kbd> 다음 <Kbd>←</Kbd>
          <Kbd>→</Kbd> 이동
        </span>
      </div>
      <div className="mb-3 h-1 overflow-hidden rounded bg-brand-50" aria-hidden>
        <div className="h-full bg-brand-600" style={{ width: `${items.length === 0 ? 0 : Math.round((answeredCount / items.length) * 100)}%` }} />
      </div>

      <div className="mb-4 rounded-lg border border-line bg-surface p-4">
        {st.showPrevious ? (
          prev ? (
            <>
              <div className="mb-1 text-xs font-semibold text-muted">
                바로 앞 행동{!prevInRange && st.pos > 0 ? ' (고른 범위 밖 — 원본 순서의 바로 앞 행)' : ''}
              </div>
              <OriginalText text={prev.originalText} className="text-muted" />
            </>
          ) : (
            <div className="text-sm text-muted">이 실습의 첫 행동입니다.</div>
          )
        ) : (
          <div className="text-sm text-muted">{st.pos === 0 ? '고른 범위의 첫 행동은?' : `${st.pos + 1}번째 행동은?`}</div>
        )}
        <div className="mt-3 text-base font-semibold text-brand-900">다음에 할 행동을 고르세요.</div>
      </div>

      {q.reducedReason && (
        <div className="mb-3">
          <Notice>{q.reducedReason}</Notice>
        </div>
      )}

      <ol className="space-y-2">
        {q.options.map((o, i) => {
          const isWrong = wrongIds.has(o.text);
          const isRight = solved && i === q.correctIndex;
          return (
            <li key={o.itemId}>
              <button
                type="button"
                className={`choice min-h-14 ${isRight ? 'border-success bg-success-50' : ''} ${isWrong ? 'border-danger-200 bg-danger-50' : ''}`}
                disabled={solved || isWrong || locked}
                aria-describedby={isRight || isWrong ? `fb-${i}` : undefined}
                onClick={() => choose(i)}
              >
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-line bg-canvas text-sm font-semibold tabular-nums text-ink">
                  {i + 1}
                </span>
                <span className="original-text min-w-0 flex-1 leading-relaxed" style={{ fontSize }}>
                  {show(o.text)}
                </span>
                {isRight && (
                  <span id={`fb-${i}`} className="flex shrink-0 items-center gap-0.5 text-xs font-semibold text-success-700">
                    <Check size={15} aria-hidden /> 정답
                  </span>
                )}
                {isWrong && (
                  <span id={`fb-${i}`} className="flex shrink-0 items-center gap-0.5 text-xs font-semibold text-danger-700">
                    <X size={15} aria-hidden /> 오답
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>

      <div aria-live="polite" className="mt-3 min-h-6 text-sm">
        {solved && atts[0]?.correct === false && <span className="text-warn-700">첫 선택은 오답으로 기록됩니다(다시 골라 맞힘).</span>}
        {!solved && wrongIds.size > 0 && <span className="text-danger-700">오답입니다. 다시 골라 보세요.</span>}
      </div>

      <div className="mt-3 flex items-center justify-between gap-2">
        <button type="button" className="btn" disabled={st.pos === 0} onClick={() => go(st.pos - 1)}>
          <ChevronLeft size={16} aria-hidden /> 이전
        </button>
        <button type="button" className={`btn ${solved ? 'btn-primary' : ''}`} onClick={next}>
          {st.pos < items.length - 1 ? (solved ? '다음' : '건너뛰기') : '끝 — 제출'} <ChevronRight size={16} aria-hidden />
        </button>
      </div>
    </div>
  );
}

function ExamView({ session, items, update, locked }: ModeViewProps<NextChoiceState>) {
  const show = useDisplayText();
  const { fontSize } = useSettings();
  const [query, setQuery] = useState('');
  const board = useMemo(() => boardOf(session, items), [session.seed, items]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = new Map(board.map((b) => [b.actionKey, show(b.text)]));
  const shown = searchCards(
    board.map((b) => ({ ...b, itemIds: b.itemIds })),
    query,
  );
  const picks = session.modeState.picks;
  const setPicks = (next: string[]) => update((s) => ({ ...s, modeState: { ...s.modeState, picks: next } }));

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <section aria-labelledby="picks-h" className="order-2 md:order-1">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="picks-h" className="text-sm font-semibold text-ink">
            내가 수행한 순서 ({picks.length})
          </h2>
          <button type="button" className="btn btn-sm" disabled={picks.length === 0 || locked} onClick={() => setPicks(picks.slice(0, -1))}>
            <Undo2 size={14} aria-hidden /> 마지막 취소
          </button>
        </div>
        {picks.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line p-4 text-sm text-muted">아래(PC는 오른쪽) 행동 보드에서 수행할 행동을 차례로 고르세요.</p>
        ) : (
          <ol className="space-y-1.5">
            {picks.map((k, i) => (
              <li key={i} className="flex items-start gap-2 rounded-md border border-line bg-surface px-3 py-2">
                <span className="w-6 shrink-0 text-right text-sm tabular-nums text-muted">{i + 1}</span>
                <span className="original-text min-w-0 flex-1 text-sm leading-relaxed">{text.get(k)}</span>
                <button
                  type="button"
                  className="btn btn-icon btn-sm border-transparent"
                  aria-label={`${i + 1}번째 선택 빼기`}
                  disabled={locked}
                  onClick={() => setPicks(picks.filter((_, j) => j !== i))}
                >
                  <X size={14} aria-hidden />
                </button>
              </li>
            ))}
          </ol>
        )}
      </section>
      <section aria-labelledby="board-h" className="order-1 md:order-2">
        <h2 id="board-h" className="mb-2 text-sm font-semibold text-ink">
          행동 보드
        </h2>
        <p className="mb-2 text-xs text-muted">순서가 섞여 있습니다. 같은 행동을 여러 번 고를 수 있습니다. 제출 전까지 정답 여부는 보이지 않습니다.</p>
        <label className="relative mb-2 block">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <input className="field pl-9" placeholder="행동 검색" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="행동 검색" />
        </label>
        <ul className="max-h-[70vh] space-y-1.5 overflow-y-auto pr-1">
          {shown.map((b) => (
            <li key={b.actionKey}>
              <button type="button" className="choice" disabled={locked} onClick={() => setPicks([...picks, b.actionKey])}>
                <span className="original-text min-w-0 flex-1 leading-relaxed" style={{ fontSize: fontSize - 1 }}>
                  {show(b.text)}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function NextChoiceView(props: ModeViewProps<NextChoiceState>) {
  return props.session.difficulty === 'exam' ? <ExamView {...props} /> : <LearningView {...props} />;
}

function NextChoiceOptions({ difficulty, value, onChange }: ModeOptionsProps) {
  if (difficulty === 'exam') return <p className="text-sm text-muted">섞인 행동 보드에서 수행 순서대로 고릅니다. 제출 뒤 전체 순서로 채점합니다.</p>;
  return (
    <div>
      <div className="mb-1 text-xs text-muted">보기 수</div>
      <Segmented
        name="보기 수"
        value={String(value.optionCount ?? 4)}
        onChange={(v) => onChange({ ...value, optionCount: Number(v) })}
        options={(difficulty === 'advanced' ? ['4', '5', '6'] : ['3', '4']).map((n) => ({ value: n, label: `${n}개` }))}
      />
      <p className="mt-1.5 text-xs text-muted">
        {difficulty === 'basic' ? '바로 앞 행동을 보여 줍니다. ' : '앞 행동을 보여 주지 않습니다. '}
        보기는 실제 체크리스트 행동만 씁니다. 서로 다른 행동이 모자라면 보기 수가 줄어듭니다.
      </p>
    </div>
  );
}

export const nextChoiceMode: ModeDefinition<NextChoiceState> = {
  mode: 'next_choice',
  defaultOptions: nextChoiceDefaultOptions,
  init: nextChoiceInit,
  finalize: nextChoiceFinalize,
  View: NextChoiceView,
  Options: NextChoiceOptions,
  allowPartialSubmit: true,
};
