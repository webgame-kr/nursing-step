import { CANONICAL_UNITS, normalizeText } from './normalize';
import type { NumericConstraint } from '../domain/schema';

/** 답안에서 찾은 수치 하나. 범위(예: 1~3ml)는 min/max 둘 다 채워진다. */
export interface Quantity {
  min: number;
  max: number;
  unit: string | null;
  isRange: boolean;
  raw: string;
}

// 긴 단위가 먼저 와야 'mg/dl'이 'mg'로 잘리지 않는다.
const UNIT_PATTERN = [...CANONICAL_UNITS]
  .sort((a, b) => b.length - a.length)
  .map((u) => u.replace(/[.*+?^${}()|[\]\\/%]/g, '\\$&'))
  .join('|');
const NUM = String.raw`(\d+\/\d+|\d+(?:\.\d+)?)`;
const UNIT = `(${UNIT_PATTERN})`;
// 단위 뒤에 영문자가 바로 붙으면(예: 'g'+'tt') 다른 단위이므로 끊는다.
const UNIT_END = '(?![a-z])';
const RANGE_RE = new RegExp(`${NUM}\\s*(?:${UNIT}${UNIT_END})?\\s*(?:~|-|에서)\\s*${NUM}\\s*(?:${UNIT}${UNIT_END})?`, 'g');
const SINGLE_RE = new RegExp(`${NUM}\\s*(?:${UNIT}${UNIT_END})?`, 'g');

function toNumber(token: string): number {
  if (token.includes('/')) {
    const [a, b] = token.split('/').map(Number);
    return (a ?? NaN) / (b ?? NaN);
  }
  return Number(token);
}

/** 답안에서 숫자(+단위)와 범위를 모두 뽑는다. */
export function extractQuantities(answer: string): Quantity[] {
  const text = normalizeText(answer);
  const found: Quantity[] = [];
  const consumed: Array<[number, number]> = [];

  for (const m of text.matchAll(RANGE_RE)) {
    const [raw, a, unitA, b, unitB] = m;
    const lo = toNumber(a!);
    const hi = toNumber(b!);
    found.push({ min: Math.min(lo, hi), max: Math.max(lo, hi), unit: unitB ?? unitA ?? null, isRange: true, raw });
    consumed.push([m.index!, m.index! + raw.length]);
  }
  for (const m of text.matchAll(SINGLE_RE)) {
    const start = m.index!;
    if (consumed.some(([s, e]) => start >= s && start < e)) continue;
    const [raw, n, unit] = m;
    const v = toNumber(n!);
    found.push({ min: v, max: v, unit: unit ?? null, isRange: false, raw });
  }
  return found;
}

const EPS = 1e-9;

/**
 * 수치 조건 하나가 답안에 있는지 본다.
 * requireUnit이면 단위까지 같아야 하고, 아니면 단위를 안 쓴 수치도 인정한다(다른 단위는 불인정).
 */
export function satisfiesConstraint(quantities: Quantity[], c: NumericConstraint, requireUnit: boolean): Quantity | null {
  const unit = c.unit.toLowerCase();
  for (const q of quantities) {
    const unitOk = q.unit === unit || (!requireUnit && q.unit === null);
    if (!unitOk) continue;
    if (c.value !== undefined) {
      const tol = c.tolerance ?? 0;
      if (!q.isRange && Math.abs(q.min - c.value) <= tol + EPS) return q;
    } else if (c.min !== undefined && c.max !== undefined) {
      if (q.isRange && Math.abs(q.min - c.min) < EPS && Math.abs(q.max - c.max) < EPS) return q;
    }
  }
  return null;
}
