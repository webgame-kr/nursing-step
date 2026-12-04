import { AlertOctagon, Inbox, Loader2, RotateCcw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import { clearStorageError, getStorageError } from '../../storage/local-store';

/** 빈 상태: 실제 데이터가 없을 때. 가짜 예시·추천을 만들지 않는다 */
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-line bg-surface px-4 py-5 text-sm">
      <div className="flex items-center gap-2 font-semibold text-ink">
        <Inbox size={16} className="text-muted" aria-hidden />
        {title}
      </div>
      {children && <div className="text-muted">{children}</div>}
      {action}
    </div>
  );
}

/** 오류 상태: 무엇이 안 됐고 어떻게 복구하는지 */
export function ErrorState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-2 rounded-lg border border-danger-200 bg-danger-50 px-4 py-4 text-sm text-danger-700">
      <div className="flex items-center gap-2 font-semibold">
        <AlertOctagon size={16} aria-hidden />
        {title}
      </div>
      {children && <div>{children}</div>}
      {action}
    </div>
  );
}

export function LoadingState({ label = '불러오는 중' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 px-1 py-6 text-sm text-muted">
      <Loader2 size={16} className="animate-spin motion-reduce:animate-none" aria-hidden />
      {label}…
    </div>
  );
}

/**
 * 저장 실패 경고(저장 공간 부족·저장소 사용 불가). 사라지지 않는다 — 사용자가 확인을 눌러야 닫힌다.
 * 쓴 답은 화면에 남아 있고, 다음 저장 때 다시 시도한다.
 */
export function StorageErrorBanner() {
  useStorageRevision();
  const err = getStorageError();
  if (!err) return null;
  return (
    <div role="alert" className="border-b border-danger-200 bg-danger-50 px-4 py-2.5 text-sm text-danger-700">
      <div className="mx-auto flex max-w-6xl flex-wrap items-start gap-2">
        <AlertOctagon size={16} className="mt-0.5 shrink-0" aria-hidden />
        <p className="min-w-0 flex-1">
          <b>저장하지 못했습니다.</b> {err} 지금 화면에 쓴 답은 남아 있습니다. 이 탭을 닫지 마세요.
        </p>
        <button type="button" className="btn btn-sm" onClick={clearStorageError}>
          확인
        </button>
      </div>
    </div>
  );
}

/**
 * 화면 오류 경계. 렌더링 중 예외가 나도 흰 화면 대신 복구 안내를 보인다.
 * 사용자에게는 내부 스택을 보이지 않는다(개발 로그는 콘솔에만).
 */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string; where?: string }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[NURSING STEP] 화면 오류', this.props.where ?? '', error, info.componentStack);
  }

  componentDidUpdate(prev: { resetKey?: string }) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-xl p-4">
        <ErrorState
          title="이 화면을 표시하는 중 문제가 생겼습니다"
          action={
            <div className="mt-1 flex flex-wrap gap-2">
              <button type="button" className="btn btn-sm" onClick={() => this.setState({ error: null })}>
                <RotateCcw size={14} aria-hidden /> 다시 시도
              </button>
              <button type="button" className="btn btn-sm" onClick={() => window.location.reload()}>
                새로고침
              </button>
              <a className="btn btn-sm" href="#/">
                홈으로
              </a>
            </div>
          }
        >
          학습 기록과 진행 중인 답은 이 브라우저에 저장돼 있어 지워지지 않았습니다. 다시 시도하거나 새로고침하세요. 계속되면 설정에서 기록을 내보내 두세요.
        </ErrorState>
      </div>
    );
  }
}

/** 페이지 머리말: 경로(선택) + 제목 + 설명 + 오른쪽 동작 */
export function PageHeader({
  title,
  description,
  crumbs,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  crumbs?: Array<{ label: string; href?: string }>;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-5">
      {crumbs && crumbs.length > 0 && (
        <nav aria-label="현재 위치" className="mb-1.5 text-sm">
          <ol className="flex flex-wrap items-center gap-1 text-muted">
            {crumbs.map((c, i) => (
              <li key={i} className="flex items-center gap-1">
                {i > 0 && <span aria-hidden>/</span>}
                {c.href ? (
                  <a className="hover:text-brand-700 hover:underline" href={c.href}>
                    {c.label}
                  </a>
                ) : (
                  <span aria-current="page">{c.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold leading-tight text-brand-900">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}

/** 거르기 칩(여러 개 중 하나 또는 켜고 끄기). 색만이 아니라 체크 표시와 aria-pressed로 상태를 알린다 */
export function FilterChips<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string; count?: number }>;
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={`inline-flex min-h-9 items-center gap-1 rounded-md border px-2.5 text-sm ${
              on ? 'border-brand-900 bg-brand-900 font-semibold text-white' : 'border-line bg-surface text-ink hover:border-brand-600'
            }`}
          >
            {on && <span aria-hidden>✓</span>}
            {o.label}
            {o.count !== undefined && <span className={`tabular-nums ${on ? 'text-white/80' : 'text-muted'}`}>{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** 자동 저장 상태(중립 표시). 실패하면 저장된 것처럼 보이지 않는다 */
export function AutosaveIndicator({ detail }: { detail?: ReactNode }) {
  useStorageRevision();
  const failed = getStorageError() !== null;
  return (
    <span className={`text-xs ${failed ? 'font-semibold text-danger-700' : 'text-muted'}`} aria-live="polite">
      {failed ? '저장 실패 — 화면 위 경고를 확인하세요' : '자동 저장'}
      {detail && <> · {detail}</>}
    </span>
  );
}
