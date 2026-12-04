import type { ReactNode } from 'react';

type Tone = 'neutral' | 'brand' | 'warn' | 'danger' | 'ok';

const TONES: Record<Tone, string> = {
  neutral: 'bg-white text-muted border-line',
  brand: 'bg-brand-50 text-brand-700 border-brand-100',
  warn: 'bg-warn-50 text-warn-700 border-warn-200',
  danger: 'bg-danger-50 text-danger-700 border-danger-200',
  ok: 'bg-brand-100 text-brand-900 border-brand-100',
};

export function Badge({ tone = 'neutral', children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span title={title} className={`inline-flex max-w-full items-center gap-1 break-keep rounded border px-1.5 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}
