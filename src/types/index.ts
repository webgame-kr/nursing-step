import type { z } from 'zod';
import type {
  BranchScenariosFileSchema,
  CalculationTemplatesFileSchema,
  DatabaseMetadataFileSchema,
  RecordKindSchema,
  RelatedRecordsFileSchema,
  InjectionSitesFileSchema,
  RIScaleFileSchema,
  SkillAreasFileSchema,
  SkillMetaFileSchema,
  SourceDifferencesFileSchema,
  SubconceptsFileSchema,
  WrittenCategorySchema,
  WrittenQuestionTypeSchema,
  WrittenTopicMetaFileSchema,
} from '../schemas/normalized.schema';
import type {
  ChecklistItemSchema,
  ChecklistItemTypeSchema,
  EMRDefinitionSchema,
  EMRFieldRuleSchema,
  GradingRuleSchema,
  HandwrittenAnnotationSchema,
  LearningSettingsSchema,
  NumericConstraintSchema,
  RawDatabaseSchema,
  RequiredConceptSchema,
  RubricItemSchema,
  SkillCoreSchema,
  SkillRubricSchema,
  SourceImageSchema,
  SourceReferenceSchema,
  WrittenExamTopicSchema,
} from '../schemas/raw-database.schema';

/** 실습이 늘어날 수 있으므로 문자열로 둔다(현재 7개 값으로 고정하지 않음). */
export type SkillId = string;
export type ChecklistItemId = string;
export type WrittenTopicId = string;
/** 원본 사진 파일 이름 */
export type SourceId = string;

export type GradingMode = 'concept' | 'strict_semantic' | 'near_verbatim';
export type RuleStatus = 'draft_rule' | 'requires_concept_rule_authoring' | 'hold_for_clinical_review' | 'validated';
export type WrittenQuestionType = z.infer<typeof WrittenQuestionTypeSchema>;
export type WrittenCategory = z.infer<typeof WrittenCategorySchema>;
export type ChecklistItemType = z.infer<typeof ChecklistItemTypeSchema>;

export type SourceReference = z.infer<typeof SourceReferenceSchema>;
export type SourceImage = z.infer<typeof SourceImageSchema>;
export type RequiredConcept = z.infer<typeof RequiredConceptSchema>;
export type NumericConstraint = z.infer<typeof NumericConstraintSchema>;
/** 원본에서 반대 표현은 문자열 하나다. */
export type ContradictionRule = string;
export type GradingRule = z.infer<typeof GradingRuleSchema>;
export type ChecklistItem = z.infer<typeof ChecklistItemSchema>;
export type EMRFieldRule = z.infer<typeof EMRFieldRuleSchema>;
export type EMRDefinitionRaw = z.infer<typeof EMRDefinitionSchema>;
export type EMRDefinition = EMRDefinitionRaw & { skillId: SkillId };
export type RubricItem = z.infer<typeof RubricItemSchema>;
export type SkillRubric = z.infer<typeof SkillRubricSchema> & { skillId: SkillId };
export type SkillCore = z.infer<typeof SkillCoreSchema>;
/** 정규화된 실습. emr·rubric은 따로 저장하고 접근 계층에서 연결한다. */
export type Skill = SkillCore;
export type WrittenExamTopic = z.infer<typeof WrittenExamTopicSchema>;
export type HandwrittenAnnotation = z.infer<typeof HandwrittenAnnotationSchema>;
export type LearningSettings = z.infer<typeof LearningSettingsSchema>;
export type DatabaseMetadata = z.infer<typeof DatabaseMetadataFileSchema>;
export type RawDatabase = z.infer<typeof RawDatabaseSchema>;

/** 원본 reviewIssues는 문자열 배열이다. 화면·문서용으로 순번 ID를 붙여 꺼낸다. */
export interface ReviewIssue {
  id: string;
  text: string;
  origin: 'database.reviewIssues';
}

export type SkillAreas = z.infer<typeof SkillAreasFileSchema>[number];
export type BranchScenario = z.infer<typeof BranchScenariosFileSchema>[number];
export type ItemSubconcepts = z.infer<typeof SubconceptsFileSchema>[number];
export type RecordKind = z.infer<typeof RecordKindSchema>;
export type RelatedRecord = z.infer<typeof RelatedRecordsFileSchema>[number];
export type InjectionSiteGuide = z.infer<typeof InjectionSitesFileSchema>;
export type InjectionSiteSkill = InjectionSiteGuide['skills'][number];
export type RIScale = z.infer<typeof RIScaleFileSchema>[number];
export type WrittenTopicMeta = z.infer<typeof WrittenTopicMetaFileSchema>[number];
export type CalculationTemplate = z.infer<typeof CalculationTemplatesFileSchema>[number];
export type SourceDifference = z.infer<typeof SourceDifferencesFileSchema>[number];
export type SkillMeta = z.infer<typeof SkillMetaFileSchema>[number];
