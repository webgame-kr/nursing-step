import type { PreparedAnswer } from './normalization';

/**
 * 답안에서 수치(값·범위·단위)를 뽑는다. 단순 "숫자 포함" 검사는 하지 않는다.
 * 같은 차원(길이·시간 등) 안에서만 단위를 환산한다. 인슐린 U, 무게 mg, 부피 mL 사이는 절대 환산하지 않는다.
 */

/** 표준 단위 → [차원, 기준 단위로의 배율] */
export const UNIT_DIMENSIONS: Record<string, [dimension: string, factor: number]> = {
  ml: ['volume', 1],
  // 리터(L): 5mL를 5L로 쓴 단위 오류를 값 오류로 잡기 위해(같은 부피 차원 안 환산, 1L = 1000mL)
  l: ['volume', 1000],
  mg: ['mass', 1],
  g: ['mass', 1000],
  'mg/ml': ['concentration', 1],
  u: ['insulin_unit', 1],
  mm: ['length', 1],
  cm: ['length', 10],
  인치: ['inch', 1],
  gauge: ['gauge', 1],
  초: ['time', 1],
  분: ['time', 60],
  시간: ['time', 3600],
  도: ['angle', 1],
  'gtt/min': ['drop_rate', 1],
  'gtt/ml': ['drop_factor', 1],
  'ml/hr': ['volume_rate', 1],
  'mg/dl': ['glucose', 1],
  gtt: ['drops', 1],
  '%': ['percent', 1],
};

export function dimensionOf(unit: string | null): string | null {
  if (unit === null) return null;
  return UNIT_DIMENSIONS[unit]?.[0] ?? null;
}

/** 같은 차원일 때만 환산. 다른 차원이면 null */
export function convert(value: number, from: string, to: string): number | null {
  const a = UNIT_DIMENSIONS[from];
  const b = UNIT_DIMENSIONS[to];
  if (!a || !b || a[0] !== b[0]) return null;
  return (value * a[1]) / b[1];
}

export interface Quantity {
  min: number;
  max: number;
  /** 답안에 쓴 숫자 그대로(환산 전) */
  rawMin: number;
  rawMax: number;
  unit: string | null;
  isRange: boolean;
  /** "약·가량·정도·쯤·내외"가 붙었는지 */
  approximate: boolean;
  comparator: 'gte' | 'lte' | 'lt' | 'gt' | null;
  raw: string;
  /** compact 기준 위치 */
  start: number;
  end: number;
}

const UNIT_ALT = Object.keys(UNIT_DIMENSIONS)
  .sort((a, b) => b.length - a.length)
  .map((u) => u.replace(/[.*+?^${}()|[\]\\/%]/g, '\\$&'))
  .join('|');
const NUM = String.raw`(\d+(?:\.\d+)?(?:\/\d+)?)`;
// 영문 단위 뒤에 영문자가 바로 오면 다른 단어다(예: g + tt)
const UNIT = `(?:\\s*(${UNIT_ALT})(?![a-z]))?`;
const RANGE_SEP = String.raw`\s*(?:~|-|에서|부터)\s*`;
const QUANTITY_RE = new RegExp(`${NUM}${UNIT}(?:${RANGE_SEP}${NUM}${UNIT}(?:\\s*까지)?)?`, 'g');

function toNumber(token: string): number {
  if (token.includes('/')) {
    const [a, b] = token.split('/').map(Number);
    return (a ?? NaN) / (b ?? NaN);
  }
  return Number(token);
}

export function extractQuantities(p: PreparedAnswer): Quantity[] {
  const out: Quantity[] = [];
  const text = p.normalized;
  for (const m of text.matchAll(QUANTITY_RE)) {
    const [raw, a, unitA, b, unitB] = m;
    const startNorm = m.index!;
    const endNorm = startNorm + raw.length;
    const unit = unitB ?? unitA ?? null;
    const lo = toNumber(a!);
    const hi = b !== undefined ? toNumber(b) : lo;
    const before = text.slice(Math.max(0, startNorm - 3), startNorm);
    const after = text.slice(endNorm, endNorm + 4);
    const comparator = /^\s*이상/.test(after)
      ? 'gte'
      : /^\s*이하/.test(after)
        ? 'lte'
        : /^\s*미만/.test(after)
          ? 'lt'
          : /^\s*초과/.test(after)
            ? 'gt'
            : null;
    out.push({
      min: Math.min(lo, hi),
      max: Math.max(lo, hi),
      rawMin: Math.min(lo, hi),
      rawMax: Math.max(lo, hi),
      unit,
      isRange: b !== undefined,
      approximate: /약\s*$/.test(before) || /^\s*(?:가량|정도|쯤|내외)/.test(after),
      comparator,
      raw: raw.trim(),
      start: p.normToCompact[startNorm] ?? 0,
      end: p.normToCompact[endNorm] ?? p.compact.length,
    });
  }
  return out;
}

export function describeQuantity(q: Pick<Quantity, 'rawMin' | 'rawMax' | 'isRange' | 'unit'>): string {
  const v = q.isRange ? `${q.rawMin}~${q.rawMax}` : `${q.rawMin}`;
  return `${v}${q.unit ?? ''}`;
}
