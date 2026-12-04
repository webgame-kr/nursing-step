import { handHygieneKindOf, mainNumberOf } from '../../domain/checklist/numbering';
import { readinessOf, type GradingReadiness } from '../../domain/grading/status';
import type { Dataset } from '../index';

/** 실제 데이터를 직접 세어 만든 요약. 원본의 validation 필드는 읽지 않는다. */
export interface DatabaseSummary {
  schemaVersion: string | null;
  counts: {
    sourceImages: number;
    skills: number;
    checklistRows: number;
    emrDefinitions: number;
    writtenTopics: number;
    skillsWithPO1AndPO5: number;
    handWashItems: number;
    handRubItems: number;
    checklistDraftRule: number;
    checklistRequiresAuthoring: number;
    writtenRequiresAuthoring: number;
    writtenClinicalHold: number;
  };
  rowsBySkill: Record<string, number>;
  lastMainNumberBySkill: Record<string, number>;
  emrItemBySkill: Record<string, string>;
  clinicalHoldTopicIds: string[];
}

export interface GradingStatusSummary {
  checklist: Record<GradingReadiness, number>;
  written: Record<GradingReadiness, number>;
  /** EMR 별칭(fieldRules)은 모두 검토 전 초안이다 */
  emrFieldRulesReviewRequired: number;
  bySkill: Array<{ skillId: string; total: number } & Record<GradingReadiness, number>>;
  /** 자동 채점이 켜진 항목 수(검증 완료 규칙만). 현재 0이 정상이다. */
  autoGradingEnabled: number;
}

const emptyReadiness = (): Record<GradingReadiness, number> => ({
  not_authored: 0,
  draft: 0,
  review_required: 0,
  clinical_hold: 0,
  validated: 0,
});

export function computeSummary(ds: Dataset): DatabaseSummary {
  const items = ds.skills.flatMap((s) => s.checklist);
  const topics = ds.writtenExam?.topics ?? [];
  const rubrics = [...ds.rubrics.values()];
  return {
    schemaVersion: ds.metadata?.schemaVersion ?? null,
    counts: {
      sourceImages: ds.sources.length,
      skills: ds.skills.length,
      checklistRows: items.length,
      emrDefinitions: ds.emr.size,
      writtenTopics: topics.length,
      skillsWithPO1AndPO5: rubrics.filter((r) => r.PO1 !== null && r.PO5 !== null).length,
      handWashItems: items.filter((c) => handHygieneKindOf(c) === 'wash').length,
      handRubItems: items.filter((c) => handHygieneKindOf(c) === 'rub').length,
      checklistDraftRule: items.filter((c) => c.grading.status === 'draft_rule').length,
      checklistRequiresAuthoring: items.filter((c) => c.grading.status === 'requires_concept_rule_authoring').length,
      writtenRequiresAuthoring: topics.filter((t) => t.gradingStatus === 'requires_concept_rule_authoring').length,
      writtenClinicalHold: topics.filter((t) => t.gradingStatus === 'hold_for_clinical_review').length,
    },
    rowsBySkill: Object.fromEntries(ds.skills.map((s) => [s.id, s.checklist.length])),
    lastMainNumberBySkill: Object.fromEntries(
      ds.skills.map((s) => [s.id, Math.max(...s.checklist.map((c) => mainNumberOf(c.number)))]),
    ),
    emrItemBySkill: Object.fromEntries([...ds.emr.values()].map((e) => [e.skillId, e.checklistItemId])),
    clinicalHoldTopicIds: topics.filter((t) => t.gradingStatus === 'hold_for_clinical_review').map((t) => t.id),
  };
}

export function computeGradingStatus(ds: Dataset): GradingStatusSummary {
  const checklist = emptyReadiness();
  const written = emptyReadiness();
  const bySkill = ds.skills.map((s) => {
    const row = { skillId: s.id, total: s.checklist.length, ...emptyReadiness() };
    for (const c of s.checklist) {
      const r = readinessOf(c.grading.status);
      row[r] += 1;
      checklist[r] += 1;
    }
    return row;
  });
  for (const t of ds.writtenExam?.topics ?? []) written[readinessOf(t.gradingStatus)] += 1;
  const items = ds.skills.flatMap((s) => s.checklist);
  return {
    checklist,
    written,
    emrFieldRulesReviewRequired: [...ds.emr.values()].reduce(
      (n, e) => n + e.fieldRules.filter((f) => f.status === 'draft_aliases_review_required').length,
      0,
    ),
    bySkill,
    autoGradingEnabled: items.filter((c) => c.grading.status === 'validated').length,
  };
}
