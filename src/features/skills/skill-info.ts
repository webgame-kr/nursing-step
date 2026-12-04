import {
  getAllSkills,
  getBranchScenarios,
  getChecklist,
  getItemSubconcepts,
  getRIScale,
  getSkillById,
  getWrittenTopicsBySkill,
} from '../../repositories/database-repository';
import { getWrittenRule } from '../../engine/grading';
import { getSectionOptions } from '../../engine/learning';
import type { Skill } from '../../types';

/**
 * 실습 카드·상세 화면에 보이는 정보. 모두 데이터에서 계산한다(화면에 숫자를 하드코딩하지 않음).
 */
export interface SkillInfo {
  skill: Skill;
  id: string;
  name: string;
  /** 원본 자료에 영문 실습명이 없다 */
  englishName: string | null;
  pages: string;
  durationMinutes: number | null;
  rowCount: number;
  emrItemIds: string[];
  specials: SpecialNote[];
}

export interface SpecialNote {
  key: string;
  title: string;
  body: string;
}

export function pageRange(skillId: string): string {
  const pages = [...new Set(getChecklist(skillId).map((i) => i.source.page))].sort((a, b) => a - b);
  if (pages.length === 0) return '자료 없음';
  return pages.length === 1 ? `p.${pages[0]}` : `p.${pages[0]}–${pages[pages.length - 1]}`;
}

/** 실습별 특수 학습 안내(분기, 하위 개념, 영역, R-I Scale, EMR, 보류 주제) */
export function specialNotes(skillId: string): SpecialNote[] {
  const out: SpecialNote[] = [];
  const checklist = getChecklist(skillId);
  const branches = getBranchScenarios(skillId);
  if (branches.length > 0) {
    const desc = branches
      .map((b) => {
        const ids = checklist.filter((i) => i.branchGroup === b.branchGroup).map((i) => i.number);
        return `${b.label} ${ids[0]}~${ids[ids.length - 1]}`;
      })
      .join(', ');
    out.push({
      key: 'branch',
      title: '분기 학습',
      body: `${desc}. 전체 학습에서는 두 분기를 모두 보여 줍니다. 범위 선택에서 한 분기만 고를 수 있습니다. 시험에서 어느 분기를 수행할지는 학교 지시가 확인되지 않아 정하지 않았습니다.`,
    });
  }
  for (const item of checklist) {
    const sub = getItemSubconcepts(item.id);
    if (sub) {
      out.push({
        key: `sub:${item.id}`,
        title: `${item.number}번 세부 구분`,
        body: `${sub.subconcepts.map((s) => `${s.marker} ${s.label}`).join(' · ')} — 평가 항목은 ${sub.officialItemCount}개 그대로입니다.`,
      });
    }
  }
  const sections = getSectionOptions(skillId);
  if (sections.length > 0) {
    out.push({
      key: 'areas',
      title: '영역별 학습',
      body: `범위 선택에서 영역을 고를 수 있습니다: ${sections.map((s) => s.label).join(', ')}.`,
    });
  }
  const ri = getRIScale(skillId);
  if (ri) {
    out.push({
      key: 'ri',
      title: 'R-I Scale',
      body: '자료에 실제 R-I Scale 표가 없어 혈당 구간별 인슐린 용량을 만들지 않습니다. 해당 행은 원문 그대로 학습합니다.',
    });
  }
  const emr = checklist.filter((i) => i.type === 'emr_record');
  if (emr.length > 0) {
    out.push({
      key: 'emr',
      title: 'EMR 기록 행',
      body: `${emr.map((i) => `${i.number}번`).join(', ')}은 체크리스트 행동으로 학습합니다. 기록 항목 시험은 STEP 4에서 따로 만듭니다.`,
    });
  }
  const held = getWrittenTopicsBySkill(skillId).filter((t) => getWrittenRule(t.id)?.status === 'clinical_hold');
  if (held.length > 0) {
    out.push({
      key: 'hold',
      title: '자동 채점 보류 주제',
      body: `${held.map((t) => t.title).join(', ')} — 임상 안전 검토 전이라 자동 채점하지 않습니다.`,
    });
  }
  return out;
}

export function getSkillInfo(skillId: string): SkillInfo | undefined {
  const skill = getSkillById(skillId);
  if (!skill) return undefined;
  const checklist = getChecklist(skillId);
  return {
    skill,
    id: skill.id,
    name: skill.name,
    englishName: null,
    pages: pageRange(skillId),
    durationMinutes: skill.durationMinutes ?? null,
    rowCount: checklist.length,
    emrItemIds: checklist.filter((i) => i.type === 'emr_record').map((i) => i.id),
    specials: specialNotes(skillId),
  };
}

export function getAllSkillInfo(): SkillInfo[] {
  return getAllSkills()
    .map((s) => getSkillInfo(s.id))
    .filter((s): s is SkillInfo => !!s);
}
