import { getEMRFields, getEMRSkillIds } from './fields';

/**
 * 실습별 EMR 비교표. EMR 정의에서 매번 만든다(하드코딩한 표 없음).
 * 같은 기록 요소는 fieldId로 묶는다. 칸에는 각 실습의 원문 표기를 그대로 보인다.
 */

export type CompareCategory = 'common' | 'specific' | 'conditional' | 'needs_check';

export const COMPARE_CATEGORY_LABELS: Record<CompareCategory, string> = {
  common: '공통 항목',
  specific: '실습별 특수 항목',
  conditional: '조건부 항목',
  needs_check: '의미 중복 확인 필요',
};

export interface CompareRow {
  fieldId: string;
  /** 대표 이름(처음 나온 실습의 원문 표기) */
  label: string;
  /** 실습 ID → 원문 표기(없으면 null) */
  cells: Record<string, string | null>;
  categories: CompareCategory[];
  notes: string[];
}

/** 원문을 고치지 않고 따로 적어 두는 확인 필요 사항 */
const NEEDS_CHECK: Array<{ fieldIds: string[]; skillId?: string; note: string }> = [
  {
    fieldIds: ['skin-test-result', 'reading-result'],
    skillId: 'id',
    note: '피내주사 원문에 "피부반응결과: 양성 혹은 음성"과 "결과"가 따로 있다. 같은 내용인지 확인 필요(둘 다 보존, 한 번만 써도 중복 감점하지 않음).',
  },
  {
    fieldIds: ['purpose', 'prn-purpose'],
    note: '정맥주사는 "투여목적"(조건 없음), 다른 투약 실습은 "필요시 투약목적"(필요시만). 같은 항목인지 확인 필요.',
  },
];

export const COMPARE_PRESETS: Array<{ id: string; label: string; skillIds: string[] }> = [
  { id: 'oral-im', label: '경구투약 · 근육주사', skillIds: ['oral', 'im'] },
  { id: 'im-sc', label: '근육주사 · 피하주사', skillIds: ['im', 'sc'] },
  { id: 'sc-id', label: '피하주사 · 피내주사', skillIds: ['sc', 'id'] },
  { id: 'id-iv', label: '피내주사 · 정맥주사', skillIds: ['id', 'iv'] },
  { id: 'med-transfusion', label: '일반 투약 · 수혈', skillIds: ['oral', 'im', 'transfusion'] },
];

export function buildEMRComparison(skillIds: readonly string[]): CompareRow[] {
  const valid = skillIds.filter((id) => getEMRSkillIds().includes(id));
  const rows = new Map<string, CompareRow>();
  const conditionalIds = new Set<string>();
  for (const sid of valid) {
    for (const f of getEMRFields(sid)) {
      if (f.conditional) conditionalIds.add(f.fieldId);
      let row = rows.get(f.fieldId);
      if (!row) {
        row = { fieldId: f.fieldId, label: f.label, cells: Object.fromEntries(valid.map((v) => [v, null])), categories: [], notes: [] };
        rows.set(f.fieldId, row);
      }
      row.cells[sid] = f.label + (f.conditional ? ' (조건부)' : '');
    }
  }
  for (const row of rows.values()) {
    const present = valid.filter((v) => row.cells[v] !== null).length;
    row.categories.push(present === valid.length && valid.length > 1 ? 'common' : 'specific');
    if (conditionalIds.has(row.fieldId)) row.categories.push('conditional');
    for (const c of NEEDS_CHECK) {
      if (!c.fieldIds.includes(row.fieldId)) continue;
      const relevant = c.skillId ? valid.includes(c.skillId) : c.fieldIds.every((id) => rows.has(id));
      if (relevant) {
        row.categories.push('needs_check');
        row.notes.push(c.note);
      }
    }
  }
  return [...rows.values()];
}
