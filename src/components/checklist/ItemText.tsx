import { Star } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ChecklistItem } from '../../types';
import { useSettings, useStarred } from '../../features/settings/useSettings';
import { toggleStar } from '../../storage/bookmarks';
import { useDisplayText } from './display-policy';

/** 원문(줄바꿈·띄어쓰기 그대로). 글자 크기는 설정값 */
export function OriginalText({ text, className = '' }: { text: string; className?: string }) {
  const { fontSize } = useSettings();
  const show = useDisplayText();
  return (
    <p className={`original-text leading-relaxed text-ink ${className}`} style={{ fontSize }}>
      {show(text)}
    </p>
  );
}

export function StarButton({ itemId, size = 18 }: { itemId: string; size?: number }) {
  const starred = useStarred();
  const on = starred.has(itemId);
  return (
    <button
      type="button"
      className="btn btn-icon border-transparent bg-transparent"
      aria-pressed={on}
      aria-label={on ? '별표 해제' : '별표'}
      title={on ? '별표 해제' : '별표(중요 표시)'}
      onClick={() => toggleStar(itemId)}
    >
      <Star size={size} className={on ? 'fill-warning text-warning' : 'text-muted'} aria-hidden />
    </button>
  );
}

export function NumberTag({ item }: { item: Pick<ChecklistItem, 'number'> }) {
  return (
    <span className="inline-flex h-7 min-w-9 shrink-0 items-center justify-center rounded border border-brand-100 bg-brand-50 px-1.5 text-sm font-semibold tabular-nums text-brand-900">
      {item.number}
    </span>
  );
}

/** 떨어진 항목 사이 표시. 이어진 순서처럼 보이지 않게 한다 */
export function GapSeparator({ children = '중간 항목 생략 — 원본에서는 사이에 다른 항목이 있습니다' }: { children?: ReactNode }) {
  return (
    <div role="separator" className="my-1 flex items-center gap-2 text-xs text-muted">
      <span className="h-px flex-1 border-t border-dashed border-line" />
      <span>{children}</span>
      <span className="h-px flex-1 border-t border-dashed border-line" />
    </div>
  );
}

export function SourceTag({ item }: { item: ChecklistItem }) {
  return <span className="text-xs text-muted">자료 p.{item.source.page}</span>;
}
