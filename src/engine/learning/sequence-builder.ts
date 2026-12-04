import type { ChecklistItem } from '../../types';
import { actionKeyOf } from './distractor-generator';
import { createRng, deriveSeed, shuffle } from './random';

/**
 * 전체 순서 조립(D)의 카드와 조작.
 * 같은 행동(같은 문구·같은 종류 손위생)은 카드 한 장 + 남은 개수로 묶는다.
 * 사용자가 놓은 순서는 항목 ID가 아니라 행동 키로 저장하므로, 같은 문구의 어느 항목을 놓았는지(ID 차이)는 순서 오류가 되지 않는다.
 */

export interface CardGroup {
  actionKey: string;
  text: string;
  /** 이 행동에 해당하는 범위 안 항목(원본 순서) */
  itemIds: string[];
}

export function buildCardGroups(items: readonly ChecklistItem[], seed: number): CardGroup[] {
  const groups = new Map<string, CardGroup>();
  for (const item of items) {
    const key = actionKeyOf(item);
    const g = groups.get(key);
    if (g) g.itemIds.push(item.id);
    else groups.set(key, { actionKey: key, text: item.originalText, itemIds: [item.id] });
  }
  return shuffle([...groups.values()], createRng(deriveSeed(seed, 'deck')));
}

/** 카드 묶음별 남은 개수 */
export function remainingCounts(groups: readonly CardGroup[], placed: readonly string[]): Map<string, number> {
  const m = new Map(groups.map((g) => [g.actionKey, g.itemIds.length]));
  for (const k of placed) m.set(k, (m.get(k) ?? 0) - 1);
  return m;
}

export function canPlace(groups: readonly CardGroup[], placed: readonly string[], key: string): boolean {
  return (remainingCounts(groups, placed).get(key) ?? 0) > 0;
}

/** at 위치에 넣는다(없으면 맨 뒤). 남은 카드가 없으면 그대로 */
export function placeCard(groups: readonly CardGroup[], placed: readonly string[], key: string, at?: number): string[] {
  if (!canPlace(groups, placed, key)) return [...placed];
  const out = [...placed];
  const pos = at === undefined ? out.length : Math.max(0, Math.min(at, out.length));
  out.splice(pos, 0, key);
  return out;
}

export function removeAt(placed: readonly string[], index: number): string[] {
  return placed.filter((_, i) => i !== index);
}

export function moveCard(placed: readonly string[], from: number, to: number): string[] {
  if (from < 0 || from >= placed.length) return [...placed];
  const out = [...placed];
  const [k] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, k!);
  return out;
}

/** 실행 취소·다시 실행용 기록 */
export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

export function historyOf<T>(present: T): History<T> {
  return { past: [], present, future: [] };
}
export function pushHistory<T>(h: History<T>, next: T, limit = 100): History<T> {
  return { past: [...h.past, h.present].slice(-limit), present: next, future: [] };
}
export function undo<T>(h: History<T>): History<T> {
  if (h.past.length === 0) return h;
  return { past: h.past.slice(0, -1), present: h.past[h.past.length - 1]!, future: [h.present, ...h.future] };
}
export function redo<T>(h: History<T>): History<T> {
  if (h.future.length === 0) return h;
  return { past: [...h.past, h.present], present: h.future[0]!, future: h.future.slice(1) };
}

/** 놓은 카드 → 채점용 답안 줄 */
export function placedToLines(groups: readonly CardGroup[], placed: readonly string[]): string[] {
  const text = new Map(groups.map((g) => [g.actionKey, g.text]));
  return placed.map((k) => text.get(k) ?? '');
}

/** 카드 검색(원문 부분 일치, 공백 무시) */
export function searchCards(groups: readonly CardGroup[], query: string): CardGroup[] {
  const q = query.replace(/\s+/g, '');
  if (!q) return [...groups];
  return groups.filter((g) => g.text.replace(/\s+/g, '').includes(q));
}
