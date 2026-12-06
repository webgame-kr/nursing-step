import { dataset, datasetLoadIssues, type Dataset } from '../data';
import type { ValidationIssue } from '../data/validation/format';
import { computeGradingStatus, computeSummary, type DatabaseSummary, type GradingStatusSummary } from '../data/validation/summary';
import { compareWithBaseline, validateDataset, type BaselineComparison } from '../data/validation/validate-database';
import { byOrder, handHygieneKindOf, type HandHygieneKind } from '../domain/checklist/numbering';
import { toExamView, type EMRExamView } from '../domain/emr/exam-view';
import type {
  BranchScenario,
  CalculationTemplate,
  ChecklistItem,
  EMRDefinition,
  InjectionSiteGuide,
  ItemSubconcepts,
  RelatedRecord,
  ReviewIssue,
  RIScale,
  Skill,
  SkillAreas,
  SkillMeta,
  SkillRubric,
  SourceDifference,
  SourceImage,
  WrittenCategory,
  WrittenExamTopic,
  WrittenTopicMeta,
} from '../types';

/**
 * 모든 학습 모드가 쓰는 데이터 접근 함수.
 * 화면은 JSON을 직접 import하지 않고 이 함수들만 쓴다.
 *
 * 없는 ID 처리
 * - getXById / getChecklistItem / getSourceReference: 없으면 undefined
 * - 실습 ID를 받아 목록을 주는 함수: 없는 실습이면 DataNotFoundError (빈 목록으로 오해하지 않게)
 */

export class DataNotFoundError extends Error {
  constructor(kind: string, id: string) {
    super(`${kind} "${id}"를 찾을 수 없습니다`);
    this.name = 'DataNotFoundError';
  }
}

const ds: Dataset = dataset;
const skillById = new Map(ds.skills.map((s) => [s.id, s]));
const itemById = new Map(ds.skills.flatMap((s) => s.checklist.map((c) => [c.id, c] as const)));
const topics = ds.writtenExam?.topics ?? [];
const topicById = new Map(topics.map((t) => [t.id, t]));
const topicMetaById = new Map(ds.annotations.writtenTopicMeta.map((m) => [m.topicId, m]));

function requireSkill(skillId: string): Skill {
  const s = skillById.get(skillId);
  if (!s) throw new DataNotFoundError('실습', skillId);
  return s;
}

/* ───── 실습·체크리스트 ───── */

export function getAllSkills(): Skill[] {
  return [...ds.skills];
}

export function getSkillById(skillId: string): Skill | undefined {
  return skillById.get(skillId);
}

/** 원본 order 순서 그대로의 전체 수행 항목. 알약·물약 같은 분기 항목도 모두 포함한다. */
export function getChecklist(skillId: string): ChecklistItem[] {
  return byOrder(requireSkill(skillId).checklist);
}

export function getChecklistItem(itemId: string): ChecklistItem | undefined {
  return itemById.get(itemId);
}

/** 원본 section 값(예: "간이 혈당측정 검사", "피하주사")으로 구간을 꺼낸다. */
export function getChecklistSection(skillId: string, section: string): ChecklistItem[] {
  return getChecklist(skillId).filter((c) => c.section === section);
}

export function getChecklistSections(skillId: string): string[] {
  return [...new Set(getChecklist(skillId).flatMap((c) => (c.section ? [c.section] : [])))];
}

/** 손위생 항목. 같은 문장이 반복돼도 항목마다 따로 돌려준다(통합하지 않음). */
export function getHandHygieneItems(skillId: string, kind?: HandHygieneKind): ChecklistItem[] {
  return getChecklist(skillId).filter((c) => {
    const k = handHygieneKindOf(c);
    return k !== null && (kind === undefined || k === kind);
  });
}

export function getConditionalItems(skillId: string): ChecklistItem[] {
  return getChecklist(skillId).filter((c) => c.condition || c.branchGroup);
}

/* ───── EMR ───── */

/** 학습·데이터 확인용 EMR 정의(기록 항목과 별칭 포함). 시험 화면에서는 쓰지 않는다. */
export function getEMRDefinition(skillId: string): EMRDefinition {
  requireSkill(skillId);
  const e = ds.emr.get(skillId);
  if (!e) throw new DataNotFoundError('EMR 정의', skillId);
  return e;
}

/** EMR 시험용. 기록 항목 목록·개수·힌트가 없는 형태만 준다. */
export function getEMRExamView(skillId: string): EMRExamView {
  return toExamView(getEMRDefinition(skillId));
}

export function getRelatedRecords(skillId: string): RelatedRecord[] {
  requireSkill(skillId);
  return ds.annotations.relatedRecords.filter((r) => r.skillId === skillId);
}

/* ───── 평가표 ───── */

export function getSkillRubric(skillId: string): SkillRubric {
  requireSkill(skillId);
  const r = ds.rubrics.get(skillId);
  if (!r) throw new DataNotFoundError('평가표', skillId);
  return r;
}

/* ───── 수기 자료 ───── */

export function getAllWrittenTopics(): WrittenExamTopic[] {
  return [...topics];
}

/** 실습의 writtenTopicIds 순서대로. 국소투약처럼 실습에 연결되지 않은 주제는 카테고리로 찾는다. */
export function getWrittenTopicsBySkill(skillId: string): WrittenExamTopic[] {
  return requireSkill(skillId).writtenTopicIds.flatMap((id) => topicById.get(id) ?? []);
}

export function getWrittenTopicsByCategory(category: WrittenCategory): WrittenExamTopic[] {
  return topics.filter((t) => topicMetaById.get(t.id)?.category === category);
}

export function getWrittenTopicById(topicId: string): WrittenExamTopic | undefined {
  return topicById.get(topicId);
}

export function getWrittenTopicMeta(topicId: string): WrittenTopicMeta | undefined {
  return topicMetaById.get(topicId);
}

/* ───── 출처·검토 ───── */

/** sourceId = 원본 사진 파일 이름 */
export function getSourceReference(sourceId: string): SourceImage | undefined {
  return ds.sources.find((s) => s.image === sourceId);
}

export function getAllSources(): SourceImage[] {
  return [...ds.sources];
}

export function getReviewIssues(): ReviewIssue[] {
  return ds.reviewIssues.map((text, i) => ({ id: `review-${i + 1}`, text, origin: 'database.reviewIssues' }));
}

export function getHandwrittenAnnotations() {
  return [...ds.handwrittenAnnotations];
}

/* ───── 학습용 메타데이터 ───── */

export function getSkillMeta(skillId: string): SkillMeta | undefined {
  return ds.annotations.skillMeta.find((m) => m.skillId === skillId);
}

export function getSkillAreas(skillId: string): SkillAreas | undefined {
  requireSkill(skillId);
  return ds.annotations.skillAreas.find((a) => a.skillId === skillId);
}

export function getBranchScenarios(skillId: string): BranchScenario[] {
  requireSkill(skillId);
  return ds.annotations.branchScenarios.filter((b) => b.skillId === skillId);
}

export function getItemSubconcepts(itemId: string): ItemSubconcepts | undefined {
  return ds.annotations.subconcepts.find((s) => s.parentItemId === itemId);
}

export function getRIScale(skillId: string): RIScale | undefined {
  return ds.annotations.riScale.find((r) => r.skillId === skillId);
}

export function getCalculationTemplates(): CalculationTemplate[] {
  return [...ds.annotations.calculationTemplates];
}

/** 실습별 주사부위 정리(원문 행·수기 주제 ID 참조 + 학습용 비교 메모) */
export function getInjectionSiteGuide(): InjectionSiteGuide {
  return ds.annotations.injectionSites;
}

export function getSourceDifferences(): SourceDifference[] {
  return [...ds.annotations.sourceDifferences];
}

/* ───── 요약·검증 ───── */

export function getDatabaseSummary(): DatabaseSummary {
  return computeSummary(ds);
}

export function getGradingStatusSummary(): GradingStatusSummary {
  return computeGradingStatus(ds);
}

export interface DataValidationReport {
  ok: boolean;
  loadIssues: ValidationIssue[];
  relationIssues: ValidationIssue[];
  baseline: BaselineComparison[];
}

/** 스키마·관계·회귀 기준값 검사를 한 번에. 원본의 validation 필드는 쓰지 않는다. */
export function getValidationReport(): DataValidationReport {
  const loadIssues = [...datasetLoadIssues];
  const relationIssues = validateDataset(ds);
  const baseline = compareWithBaseline(computeSummary(ds));
  return {
    ok: loadIssues.length === 0 && relationIssues.length === 0 && baseline.every((b) => b.ok),
    loadIssues,
    relationIssues,
    baseline,
  };
}

export function getDatabaseMetadata() {
  return ds.metadata;
}
