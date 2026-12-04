import { AlertTriangle, Check, CircleHelp, Minus, X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { RESULT_STATUS_LABELS, type ResultStatus } from '../../engine/learning/types';

/** 상태 표시: 색만으로 구분하지 않고 아이콘 + 글자를 함께 쓴다 */
const STATUS_STYLE: Record<ResultStatus, { cls: string; icon: ReactNode }> = {
  correct: { cls: 'bg-brand-100 text-brand-900 border-brand-100', icon: <Check size={13} aria-hidden /> },
  partial: { cls: 'bg-warn-50 text-warn-700 border-warn-200', icon: <Minus size={13} aria-hidden /> },
  incorrect: { cls: 'bg-danger-50 text-danger-700 border-danger-200', icon: <X size={13} aria-hidden /> },
  unanswered: { cls: 'bg-danger-50 text-danger-700 border-danger-200', icon: <X size={13} aria-hidden /> },
  missing: { cls: 'bg-danger-50 text-danger-700 border-danger-200', icon: <X size={13} aria-hidden /> },
  uncertain: { cls: 'bg-white text-warn-700 border-warn-200', icon: <CircleHelp size={13} aria-hidden /> },
  ungraded: { cls: 'bg-white text-muted border-line', icon: <CircleHelp size={13} aria-hidden /> },
  not_applicable: { cls: 'bg-white text-muted border-line', icon: <Minus size={13} aria-hidden /> },
};

export function StatusBadge({ status, label }: { status: ResultStatus; label?: string }) {
  const s = STATUS_STYLE[status];
  return (
    <span className={`inline-flex max-w-full items-center gap-1 break-keep rounded border px-1.5 py-0.5 text-xs font-semibold ${s.cls}`}>
      {s.icon}
      {label ?? RESULT_STATUS_LABELS[status]}
    </span>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn'; children: ReactNode }) {
  return (
    <div
      role="note"
      className={`flex gap-2 rounded-md border px-3 py-2 text-sm ${tone === 'warn' ? 'border-warn-200 bg-warn-50 text-warn-700' : 'border-line bg-white text-muted'}`}
    >
      {tone === 'warn' && <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden />}
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** 라디오 묶음(버튼 모양). 키보드: Tab으로 들어가 방향키로 고른다(브라우저 기본 라디오) */
export function Segmented<T extends string>({
  name,
  value,
  options,
  onChange,
  disabled,
}: {
  name: string;
  value: T;
  options: Array<{ value: T; label: ReactNode; disabled?: boolean; title?: string }>;
  onChange: (v: T) => void;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={name} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <label
            key={o.value}
            title={o.title}
            className={`inline-flex min-h-9 cursor-pointer items-center rounded-md border px-3 py-1.5 text-sm has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-brand-600 ${
              active ? 'border-brand-900 bg-brand-900 font-semibold text-white' : 'border-line bg-white text-ink hover:border-brand-600'
            } ${o.disabled || disabled ? 'cursor-not-allowed opacity-45' : ''}`}
          >
            <input
              type="radio"
              className="sr-only"
              name={name}
              value={o.value}
              checked={active}
              disabled={o.disabled || disabled}
              onChange={() => onChange(o.value)}
            />
            {o.label}
          </label>
        );
      })}
    </div>
  );
}

/** 확인 대화상자. Esc로 닫힌다 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = '취소',
  onConfirm,
  onCancel,
  danger,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg border border-line bg-white p-0 text-ink backdrop:bg-black/30"
    >
      <div className="p-5">
        <h2 className="text-base font-semibold text-brand-900">{title}</h2>
        <div className="mt-2 text-sm text-muted">{children}</div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button type="button" className={`btn ${danger ? 'border-danger-700 bg-danger-700 text-white' : 'btn-primary'}`} onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="hidden rounded border border-line bg-canvas px-1 font-sans text-[11px] text-muted md:inline">{children}</kbd>;
}

export function Pct({ value }: { value: number | null }) {
  return <>{value === null ? '—' : `${Math.round(value * 100)}%`}</>;
}
