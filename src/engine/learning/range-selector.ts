import { getBranchScenarios, getChecklist, getChecklistItem, getSkillAreas } from '../../repositories/database-repository';
import { handHygieneKindOf } from '../../domain/checklist/numbering';
import { getChecklistRule } from '../grading';
import type { ChecklistItem } from '../../types';
import type { RangeSpec } from './types';

/**
 * 학습 범위 선택. 결과는 항상 원본 order 순서다. 번호 문자열("3-1")로 정렬하지 않는다.
 * 떨어진 항목을 고르면 contiguous=false와 끊긴 위치(gaps)를 돌려준다. 화면은 이를 이어진 순서처럼 보이면 안 된다.
 */

export interface RangeContext {
  starred?: ReadonlySet<string>;
  /** 이전에 틀린 항목 */
  wrong?: ReadonlySet<string>;
}

export interface RangeSelection {
  items: ChecklistItem[];
  /** 고른 항목이 원본에서 끊김 없이 이어지는가 */
  contiguous: boolean;
  /** items[i] 바로 앞에서 원본 항목이 빠진 경우 i 목록(i ≥ 1) */
  gapsBefore: number[];
  label: string;
}

export interface SectionOption {
  key: string;
  label: string;
  itemIds: string[];
  /** skill-areas 주석인가, 원문 section 표기인가 */
  source: 'area' | 'section';
}

/** 고를 수 있는 영역. 원문 section 표기(sc-bst)와 손으로 만든 영역 주석(id·iv·transfusion)을 함께 준다. */
export function getSectionOptions(skillId: string): SectionOption[] {
  const checklist = getChecklist(skillId);
  const out: SectionOption[] = [];
  const sections = [...new Set(checklist.map((i) => i.section).filter((s): s is string => !!s))];
  for (const s of sections) {
    out.push({ key: `section:${s}`, label: s, itemIds: checklist.filter((i) => i.section === s).map((i) => i.id), source: 'section' });
  }
  for (const a of getSkillAreas(skillId)?.areas ?? []) {
    out.push({ key: `area:${a.key}`, label: a.label, itemIds: [...a.itemIds], source: 'area' });
  }
  return out;
}

export function isPatientIdItem(item: ChecklistItem): boolean {
  return /대상자를\s*확인|개방형으로\s*질문/.test(item.originalText);
}
export function isPrepItem(item: ChecklistItem): boolean {
  return /준비한다/.test(item.originalText);
}
export function isClosingItem(item: ChecklistItem): boolean {
  return /정리한다|폐기|버린다|버리고/.test(item.originalText);
}

/** 조건부 항목: 채점 규칙의 상황 조건(itemCondition), 원문 조건 표기, 분기 묶음 */
export function isConditionalItem(item: ChecklistItem): boolean {
  return !!item.condition || !!item.branchGroup || !!getChecklistRule(item.id)?.itemCondition;
}

export function resolveRange(skillId: string, spec: RangeSpec, ctx: RangeContext = {}): RangeSelection {
  const checklist = getChecklist(skillId);
  let picked: ChecklistItem[];
  let label: string;
  switch (spec.kind) {
    case 'all':
      picked = checklist;
      label = '전체';
      break;
    case 'interval': {
      const a = getChecklistItem(spec.fromId);
      const b = getChecklistItem(spec.toId);
      if (!a || !b || !spec.fromId.startsWith(`${skillId}:`) || !spec.toId.startsWith(`${skillId}:`)) {
        picked = [];
        label = '구간(잘못된 항목)';
        break;
      }
      const lo = Math.min(a.order, b.order);
      const hi = Math.max(a.order, b.order);
      picked = checklist.filter((i) => i.order >= lo && i.order <= hi);
      const first = a.order <= b.order ? a : b;
      const last = a.order <= b.order ? b : a;
      label = `${first.number}번 ~ ${last.number}번`;
      break;
    }
    case 'section': {
      const opt = getSectionOptions(skillId).find((o) => o.key === spec.key);
      const ids = new Set(opt?.itemIds ?? []);
      picked = checklist.filter((i) => ids.has(i.id));
      label = opt ? `영역: ${opt.label}` : '영역(없음)';
      break;
    }
    case 'manual': {
      const ids = new Set(spec.itemIds);
      picked = checklist.filter((i) => ids.has(i.id));
      label = `직접 선택 ${picked.length}개`;
      break;
    }
    case 'starred':
      picked = checklist.filter((i) => ctx.starred?.has(i.id));
      label = '별표 항목';
      break;
    case 'wrong':
      picked = checklist.filter((i) => ctx.wrong?.has(i.id));
      label = '이전에 틀린 항목';
      break;
    case 'hand_hygiene':
      picked = checklist.filter((i) => handHygieneKindOf(i) !== null);
      label = '손위생 항목';
      break;
    case 'conditional':
      picked = checklist.filter(isConditionalItem);
      label = '조건이 있는 항목';
      break;
    case 'branch': {
      picked = checklist.filter((i) => i.branchGroup === spec.branchGroup);
      const b = getBranchScenarios(skillId).find((s) => s.branchGroup === spec.branchGroup);
      label = `분기: ${b?.label ?? spec.branchGroup}`;
      break;
    }
  }
  return { items: picked, ...continuity(checklist, picked), label };
}

/** 고른 항목이 원본 순서에서 이어지는지, 어디서 끊기는지 */
export function continuity(checklist: readonly ChecklistItem[], picked: readonly ChecklistItem[]): { contiguous: boolean; gapsBefore: number[] } {
  const pos = new Map(checklist.map((i, idx) => [i.id, idx]));
  const gapsBefore: number[] = [];
  for (let k = 1; k < picked.length; k++) {
    if (pos.get(picked[k]!.id)! !== pos.get(picked[k - 1]!.id)! + 1) gapsBefore.push(k);
  }
  return { contiguous: gapsBefore.length === 0, gapsBefore };
}

export function describeRangeSpec(spec: RangeSpec): string {
  switch (spec.kind) {
    case 'all':
      return '전체';
    case 'interval':
      return '번호 구간';
    case 'section':
      return '영역';
    case 'manual':
      return '직접 선택';
    case 'starred':
      return '별표';
    case 'wrong':
      return '이전 오답';
    case 'hand_hygiene':
      return '손위생';
    case 'conditional':
      return '조건부 항목';
    case 'branch':
      return '분기';
  }
}
