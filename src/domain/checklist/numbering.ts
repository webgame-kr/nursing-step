import type { ChecklistItem, ChecklistItemType } from '../../types';

/**
 * 원본 번호("3-1", "2-1", "12")에서 앞의 기본 번호만 꺼낸다.
 * 번호는 문자열이며, 수행 순서는 항상 order로 정한다(번호를 사전식 정렬하지 않는다).
 */
export function mainNumberOf(number: string): number {
  const m = /^(\d+)/.exec(number);
  return m ? Number(m[1]) : Number.NaN;
}

export function isSubItem(number: string): boolean {
  return /^\d+-\d+$/.test(number);
}

/** 원본 order 순서로 정렬한 새 배열. 원본 배열은 건드리지 않는다. */
export function byOrder(items: readonly ChecklistItem[]): ChecklistItem[] {
  return [...items].sort((a, b) => a.order - b.order);
}

export type HandHygieneKind = 'wash' | 'rub';

const HAND_HYGIENE: Partial<Record<ChecklistItemType, HandHygieneKind>> = {
  hand_hygiene_wash: 'wash',
  hand_hygiene_rub: 'rub',
};

/** 손위생 항목이면 종류(물·비누 손씻기 / 손소독제)를, 아니면 null. 같은 문장이어도 항목마다 따로 센다. */
export function handHygieneKindOf(item: ChecklistItem): HandHygieneKind | null {
  return HAND_HYGIENE[item.type] ?? null;
}
