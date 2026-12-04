import { getAllSkills, getChecklistItem, getEMRDefinition } from '../../repositories/database-repository';
import { getEMRRule } from '../grading';

/**
 * EMR 기록 요소 접근. 기록 요소 ID는 `emr:<skillId>:<fieldId>`(fieldId는 src/data/grading-rules/emr/<skill>.json).
 * 항목 이름(label)은 원본 EMR 정의(src/data/emr/<skill>.json fields) 표기 그대로 쓴다.
 * 이 목록은 학습 화면·결과 화면 전용이다. 시험 화면에는 항목 이름·개수를 보이지 않는다.
 */

export interface EMRFieldInfo {
  itemId: string;
  skillId: string;
  fieldId: string;
  /** 원문 표기(예: "필요시 투약목적", "피부반응결과: 양성 혹은 음성") */
  label: string;
  /** 원본 정의의 별칭(교수 검토 전 초안) */
  aliases: string[];
  conditional: boolean;
  conditionKey: string | null;
  valueKind: string;
}

export interface EMRSourceInfo {
  skillId: string;
  skillName: string;
  /** 체크리스트의 EMR 기록 행 ID(예: im:25) */
  checklistItemId: string;
  checklistNumber: string;
  /** 체크리스트 행 원문(수정하지 않음) */
  originalText: string;
  page: number | null;
}

export const EMR_PREFIX = 'emr:';

export function emrItemId(skillId: string, fieldId: string): string {
  return `${EMR_PREFIX}${skillId}:${fieldId}`;
}

export function parseEmrItemId(itemId: string): { skillId: string; fieldId: string } | null {
  if (!itemId.startsWith(EMR_PREFIX)) return null;
  const rest = itemId.slice(EMR_PREFIX.length);
  const i = rest.indexOf(':');
  if (i <= 0) return null;
  return { skillId: rest.slice(0, i), fieldId: rest.slice(i + 1) };
}

export function isEmrItemId(itemId: string): boolean {
  return parseEmrItemId(itemId) !== null;
}

/** EMR 정의가 있는 실습 ID(데이터 순서) */
export function getEMRSkillIds(): string[] {
  return getAllSkills()
    .map((s) => s.id)
    .filter((id) => {
      try {
        getEMRDefinition(id);
        return true;
      } catch {
        return false;
      }
    });
}

/** 실습의 기록 요소(원문 순서). 채점 규칙이 없으면 원본 정의 순서로 fieldId 없이 만든다 */
export function getEMRFields(skillId: string): EMRFieldInfo[] {
  const def = getEMRDefinition(skillId);
  const rule = getEMRRule(skillId);
  if (!rule) {
    return def.fieldRules.map((f, i) => ({
      itemId: emrItemId(skillId, `field-${i + 1}`),
      skillId,
      fieldId: `field-${i + 1}`,
      label: f.label,
      aliases: f.aliases,
      conditional: f.conditional,
      conditionKey: null,
      valueKind: 'text',
    }));
  }
  return rule.fields.map((f) => {
    const src = def.fieldRules.find((r) => r.label === f.sourceLabel);
    return {
      itemId: emrItemId(skillId, f.fieldId),
      skillId,
      fieldId: f.fieldId,
      label: f.sourceLabel,
      aliases: src?.aliases ?? [],
      conditional: f.conditionKey !== undefined,
      conditionKey: f.conditionKey ?? null,
      valueKind: f.valueKind,
    };
  });
}

export function getEMRField(itemId: string): EMRFieldInfo | undefined {
  const p = parseEmrItemId(itemId);
  if (!p) return undefined;
  try {
    return getEMRFields(p.skillId).find((f) => f.fieldId === p.fieldId);
  } catch {
    return undefined;
  }
}

export function getEMRSource(skillId: string): EMRSourceInfo {
  const def = getEMRDefinition(skillId);
  const item = getChecklistItem(def.checklistItemId);
  const skill = getAllSkills().find((s) => s.id === skillId);
  return {
    skillId,
    skillName: skill?.name ?? skillId,
    checklistItemId: def.checklistItemId,
    checklistNumber: item?.number ?? '?',
    originalText: item?.originalText ?? '',
    page: item?.source.page ?? null,
  };
}

export function emrSourceRef(skillId: string): string {
  const p = getEMRSource(skillId).page;
  return p === null ? '자료집(쪽 확인 필요)' : `자료집 p.${p}`;
}

export function emrRuleVersion(skillId: string): string | null {
  return getEMRRule(skillId)?.version ?? null;
}

export function emrRuleStatus(skillId: string): string | null {
  return getEMRRule(skillId)?.status ?? null;
}

/** 조건부 기록 설명(원문에 적힌 '필요시'·'투약 못한 이유' 등을 풀어 쓴 학습용 안내. 원문 자체는 바꾸지 않음) */
export const CONDITION_EXPLANATIONS: Record<string, string> = {
  prn_medication: '필요시(PRN) 투약인 경우에만 투약 목적을 기록한다.',
  medication_not_given: '투약하지 못한 경우에만 그 이유를 기록한다.',
  glucose_measured: '혈당을 측정한 경우에 혈당측정결과와 인슐린 투여량을 기록한다(사례 기반 시험에서 적용 여부 판단).',
};
