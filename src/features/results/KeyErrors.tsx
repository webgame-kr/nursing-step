import { AlertTriangle } from 'lucide-react';
import { ERROR_TYPE_LABELS, type ErrorType, type ResultRow } from '../../engine/learning';

/**
 * "먼저 복습할 것": 실제 결과 행의 오류 유형(errorTypes)·상태에서만 만든다.
 * 검토 필요·규칙 미작성·안전 보류는 확정 오류가 아니므로 여기서 세지 않는다(따로 표시).
 */
const NOT_CONFIRMED: ReadonlySet<ErrorType> = new Set(['review_uncertain', 'rule_missing', 'clinical_hold']);

/** 손위생 행(원문에 손위생·손씻기·손소독이 있는 행) */
const HAND_HYGIENE = /손\s*위생|손\s*씻|손\s*소독|손소독제|물과\s*비누/;

export interface KeyErrorGroup {
  key: string;
  label: string;
  /** 오류가 난 행 번호(원본 번호 또는 주제명) */
  refs: string[];
}

function isWrong(r: ResultRow): boolean {
  return r.status === 'incorrect' || r.status === 'missing' || r.status === 'unanswered' || r.status === 'partial' || r.orderError;
}

export function keyErrorGroups(rows: ResultRow[], refOf: (r: ResultRow) => string = (r) => r.number): KeyErrorGroup[] {
  const map = new Map<string, KeyErrorGroup>();
  const add = (key: string, label: string, r: ResultRow) => {
    const g = map.get(key) ?? { key, label, refs: [] };
    const ref = refOf(r);
    if (!g.refs.includes(ref)) g.refs.push(ref);
    map.set(key, g);
  };
  for (const r of rows) {
    if (r.judgedBy === 'self' || !isWrong(r)) continue;
    // 손위생은 따로 모은다(누락·시점 오류)
    if (HAND_HYGIENE.test(r.originalText) && (r.status === 'missing' || r.status === 'unanswered' || r.orderError)) {
      add('hand_hygiene', r.orderError ? '손위생 시점(순서) 오류·누락' : '손위생 누락', r);
    }
    const types = (r.errorTypes ?? []).filter((t) => !NOT_CONFIRMED.has(t));
    if (types.length === 0) {
      if (r.orderError) add('cl_order', ERROR_TYPE_LABELS.cl_order, r);
      else if (r.status === 'missing' || r.status === 'unanswered') add('missing', '누락·미응답', r);
      else add('wrong', '오답·부분 정답', r);
      continue;
    }
    for (const t of types) add(t, ERROR_TYPE_LABELS[t], r);
  }
  return [...map.values()].sort((a, b) => b.refs.length - a.refs.length);
}

/** 확정 판정이 아닌 행(검토 필요·미채점) 수 */
export function pendingCount(rows: ResultRow[]): number {
  return rows.filter((r) => r.status === 'uncertain' || r.status === 'ungraded' || (r.errorTypes ?? []).some((t) => NOT_CONFIRMED.has(t))).length;
}

export function KeyErrors({
  rows,
  refOf,
  limit = 6,
  title = '먼저 복습할 것',
}: {
  rows: ResultRow[];
  refOf?: (r: ResultRow) => string;
  limit?: number;
  title?: string;
}) {
  const groups = keyErrorGroups(rows, refOf);
  if (groups.length === 0) {
    return (
      <section className="rounded-lg border border-line bg-surface px-4 py-3 text-sm">
        <h2 className="font-semibold text-ink">{title}</h2>
        <p className="mt-1 text-muted">확정된 오류가 없습니다. 검토 필요·미채점 항목은 아래 목록에서 따로 확인하세요.</p>
      </section>
    );
  }
  return (
    <section className="rounded-lg border border-warn-200 bg-warn-50 px-4 py-3 text-sm" aria-labelledby="key-errors-h">
      <h2 id="key-errors-h" className="flex items-center gap-1.5 font-semibold text-warn-700">
        <AlertTriangle size={15} aria-hidden /> {title}
      </h2>
      <ul className="mt-2 space-y-1">
        {groups.slice(0, limit).map((g) => (
          <li key={g.key} className="flex flex-wrap gap-x-2 text-ink">
            <b className="font-semibold">{g.label}</b>
            <span className="tabular-nums text-muted">{g.refs.length}개</span>
            <span className="min-w-0 text-muted">
              {g.refs.slice(0, 12).join(', ')}
              {g.refs.length > 12 ? ' …' : ''}
            </span>
          </li>
        ))}
      </ul>
      {groups.length > limit && <p className="mt-1 text-xs text-muted">그 밖의 오류 유형 {groups.length - limit}개는 아래 목록에서 확인하세요.</p>}
    </section>
  );
}
