import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { AutosaveIndicator } from '../../../components/common/states';
import { Kbd, Segmented } from '../../../components/common/ui';
import { useKeyboardShortcuts } from '../../../hooks/useKeyboardShortcuts';
import type { ModeDefinition, ModeOptionsProps, ModeViewProps } from '../types';
import { answerLines, fullWriteDefaultOptions, fullWriteFinalize, fullWriteInit, type FullWriteState, type FullWriteStyle } from './logic';

/**
 * H 전체 자유서술 실전. 힌트·번호·항목 수·정답 여부를 보이지 않는다.
 * 쓸 때마다 세션에 바로 저장된다.
 */

function AutoGrowTextarea({
  value,
  onChange,
  disabled,
  label,
  autoFocus,
  id,
  onCtrlEnter,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
  label: string;
  autoFocus?: boolean;
  id?: string;
  /** Ctrl+Enter: 아래에 행동 추가(한글 조합 중에는 무시) */
  onCtrlEnter?: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      aria-label={label}
      className="field min-h-[4.5rem] overflow-hidden"
      rows={2}
      value={value}
      disabled={disabled}
      autoFocus={autoFocus}
      id={id}
      onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => {
        if (!onCtrlEnter || e.nativeEvent.isComposing || e.keyCode === 229) return;
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          onCtrlEnter();
        }
      }}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

function FullWriteView({ session, update, locked, requestSubmit }: ModeViewProps<FullWriteState>) {
  const st = session.modeState;
  const set = (fn: (s: FullWriteState) => FullWriteState) => {
    if (locked) return;
    update((s) => ({ ...s, modeState: fn(s.modeState) }));
  };
  useKeyboardShortcuts({ 'Ctrl+Enter': () => !locked && requestSubmit() }, !locked);

  const written = answerLines(st);
  const chars = written.join('').length;
  // 칸을 끼워 넣은 뒤 그 칸으로 포커스
  const [focusLine, setFocusLine] = useState<number | null>(null);
  useEffect(() => {
    if (focusLine === null) return;
    document.getElementById(`fw-line-${focusLine}`)?.focus();
    setFocusLine(null);
  }, [focusLine, st.lines.length]);
  const insertAfter = (i: number) => {
    set((s) => ({ ...s, lines: [...s.lines.slice(0, i + 1), '', ...s.lines.slice(i + 1)] }));
    setFocusLine(i + 1);
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">
        수행 순서대로 씁니다. 한 줄(한 칸)에 한 행동을 권장합니다.{' '}
        {st.style === 'textarea' ? (
          <>
            <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> 제출
          </>
        ) : (
          <>
            칸 안에서 <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> 아래에 행동 추가
          </>
        )}
      </p>

      {st.style === 'textarea' ? (
        <textarea
          aria-label="전체 수행 순서 답안"
          className="field min-h-[50vh]"
          value={st.text}
          disabled={locked}
          autoFocus
          onChange={(e) => {
            const text = e.target.value;
            set((s) => ({ ...s, text }));
          }}
        />
      ) : (
        <ol className="space-y-2">
          {st.lines.map((line, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="mt-2.5 w-7 shrink-0 text-right text-sm font-semibold tabular-nums text-brand-900">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <AutoGrowTextarea
                  id={`fw-line-${i}`}
                  onCtrlEnter={() => !locked && insertAfter(i)}
                  label={`${i + 1}번째 행동`}
                  value={line}
                  disabled={locked}
                  autoFocus={i === st.lines.length - 1 && i > 0 && line === ''}
                  onChange={(v) => set((s) => ({ ...s, lines: s.lines.map((l, k) => (k === i ? v : l)) }))}
                />
              </div>
              <div className="flex shrink-0 flex-col gap-0.5 sm:flex-row">
                <button
                  type="button"
                  className="btn btn-icon btn-sm"
                  aria-label={`${i + 1}번째 위로`}
                  disabled={locked || i === 0}
                  onClick={() => set((s) => ({ ...s, lines: swap(s.lines, i, i - 1) }))}
                >
                  <ArrowUp size={14} aria-hidden />
                </button>
                <button
                  type="button"
                  className="btn btn-icon btn-sm"
                  aria-label={`${i + 1}번째 아래로`}
                  disabled={locked || i === st.lines.length - 1}
                  onClick={() => set((s) => ({ ...s, lines: swap(s.lines, i, i + 1) }))}
                >
                  <ArrowDown size={14} aria-hidden />
                </button>
                <button
                  type="button"
                  className="btn btn-icon btn-sm"
                  aria-label={`${i + 1}번째 지우기`}
                  disabled={locked || (st.lines.length === 1 && line === '')}
                  onClick={() => set((s) => ({ ...s, lines: s.lines.length === 1 ? [''] : s.lines.filter((_, k) => k !== i) }))}
                >
                  <Trash2 size={14} aria-hidden />
                </button>
              </div>
            </li>
          ))}
          <li className="pl-9">
            <button type="button" className="btn btn-sm" disabled={locked} onClick={() => set((s) => ({ ...s, lines: [...s.lines, ''] }))}>
              <Plus size={14} aria-hidden /> 행동 추가
            </button>
          </li>
        </ol>
      )}

      <p className="text-xs text-muted">
        {locked ? (
          <span role="status">
            시간이 끝나 입력이 잠겼습니다. 쓴 내용은 남아 있습니다. · 내가 쓴 줄 {written.length}개 · {chars}자
          </span>
        ) : (
          <AutosaveIndicator detail={`내가 쓴 줄 ${written.length}개 · ${chars}자`} />
        )}
      </p>
    </div>
  );
}

function swap(xs: string[], a: number, b: number): string[] {
  if (b < 0 || b >= xs.length) return xs;
  const out = [...xs];
  [out[a], out[b]] = [out[b]!, out[a]!];
  return out;
}

function FullWriteOptions({ value, onChange }: ModeOptionsProps) {
  const style: FullWriteStyle = value.style === 'textarea' ? 'textarea' : 'lines';
  return (
    <div className="space-y-2">
      <div className="text-sm font-medium text-ink">입력 방식</div>
      <Segmented<FullWriteStyle>
        name="입력 방식"
        value={style}
        onChange={(v) => onChange({ ...value, style: v })}
        options={[
          { value: 'lines', label: '행동별 칸' },
          { value: 'textarea', label: '큰 입력창 하나' },
        ]}
      />
      <p className="text-xs text-muted">시험 중에는 힌트와 정답 여부를 보이지 않습니다. 제출하면 전체 순서를 채점합니다.</p>
    </div>
  );
}

export const fullWriteMode: ModeDefinition<FullWriteState> = {
  mode: 'full_write',
  defaultOptions: fullWriteDefaultOptions,
  init: fullWriteInit,
  finalize: fullWriteFinalize,
  View: FullWriteView,
  Options: FullWriteOptions,
  allowPartialSubmit: true,
};
