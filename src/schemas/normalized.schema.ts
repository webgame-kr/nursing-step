import { z } from 'zod';
import {
  DeclaredValidationSchema,
  EMRDefinitionSchema,
  HandwrittenAnnotationSchema,
  LearningSettingsSchema,
  SkillRubricSchema,
  SourceImageSchema,
  SourcePolicySchema,
} from './raw-database.schema';

/**
 * src/data/ 아래 정규화 파일 스키마.
 * 정규화는 원본을 "나누기만" 한다. 내용은 바꾸지 않으며, 분리 후 다시 연결할 수 있도록 skillId만 붙인다.
 * 실습 파일(skills/<id>.json)은 raw-database.schema.ts의 SkillCoreSchema를 그대로 쓴다.
 */

export const NormalizedEMRFileSchema = EMRDefinitionSchema.extend({ skillId: z.string().min(1) }).strict();
export const NormalizedRubricFileSchema = SkillRubricSchema.extend({ skillId: z.string().min(1) }).strict();
export const SourcesFileSchema = z.array(SourceImageSchema).min(1);
export const ReviewIssuesFileSchema = z.array(z.string().min(1));
export const HandwrittenAnnotationsFileSchema = z.array(HandwrittenAnnotationSchema);

export const DatabaseMetadataFileSchema = z
  .object({
    schemaVersion: z.string().min(1),
    project: z.literal('NURSING STEP'),
    language: z.literal('ko-KR'),
    sourcePolicy: SourcePolicySchema,
    settings: LearningSettingsSchema,
    /** 원본의 validation 필드(자체 기록). 검증 성공 판단에 쓰지 않는다. */
    validation: DeclaredValidationSchema,
  })
  .strict();

export const ImportManifestSchema = z
  .object({
    rawPath: z.string().min(1),
    rawSha256: z.string().regex(/^[0-9a-f]{64}$/),
    schemaVersion: z.string().min(1),
    /** 원본 skills 배열의 순서. 다시 합칠 때 이 순서를 쓴다. */
    skillOrder: z.array(z.string().min(1)).min(1),
    files: z.array(z.object({ path: z.string().min(1), rawPointer: z.string().min(1) }).strict()).min(1),
  })
  .strict();

/* ───────── 학습용 메타데이터(annotations) ─────────
 * 원본에 없는 "분류·연결 정보"만 담는다. 원문 문장을 복사하거나 새로 쓰지 않고 ID로만 가리킨다.
 * 모든 항목은 검토 전 초안 상태를 갖는다.
 */

export const AnnotationStatusSchema = z.enum(['draft_review_required', 'confirmed_from_source']);

export const SkillAreasFileSchema = z.array(
  z
    .object({
      skillId: z.string().min(1),
      status: AnnotationStatusSchema,
      areas: z.array(z.object({ key: z.string().min(1), label: z.string().min(1), itemIds: z.array(z.string().min(1)).min(1) }).strict()).min(1),
    })
    .strict(),
);

export const BranchScenariosFileSchema = z.array(
  z
    .object({
      skillId: z.string().min(1),
      branchGroup: z.string().min(1),
      label: z.string().min(1),
      /** 전체 원문 학습에서는 항상 표시한다. */
      studyDefault: z.literal('show_all'),
      /** 시험에서 자동 제외 규칙은 학교 시험 방식 확인 전까지 정하지 않는다. */
      examActivation: z.literal('undecided_requires_exam_instruction'),
    })
    .strict(),
);

export const SubconceptsFileSchema = z.array(
  z
    .object({
      parentItemId: z.string().min(1),
      purpose: z.string().min(1),
      /** 하위 개념은 평가 항목 번호를 바꾸지 않는다. 원문 속 표시(①…)와 이름만 가리킨다. */
      officialItemCount: z.literal(1),
      status: AnnotationStatusSchema,
      subconcepts: z.array(z.object({ key: z.string().min(1), marker: z.string().min(1), label: z.string().min(1) }).strict()).min(1),
    })
    .strict(),
);

export const RecordKindSchema = z.enum([
  'emr',
  'glucose_record_sheet',
  'insulin_site_record_sheet',
  'infusion_bag_label',
  'film_dressing_record',
  'skin_marking',
]);

export const RelatedRecordsFileSchema = z.array(
  z
    .object({
      skillId: z.string().min(1),
      itemId: z.string().min(1),
      kind: RecordKindSchema,
      label: z.string().min(1),
      linkedEmrItemId: z.string().min(1),
    })
    .strict(),
);

export const RIScaleFileSchema = z.array(
  z
    .object({
      skillId: z.string().min(1),
      referencedByItemIds: z.array(z.string().min(1)).min(1),
      /** 실제 처방표가 없으므로 구간·단위를 만들지 않는다. */
      tableStatus: z.literal('not_provided_in_source'),
      ranges: z.array(z.object({ minMgDl: z.number(), maxMgDl: z.number().nullable(), insulinUnits: z.number() }).strict()).max(0),
    })
    .strict(),
);

export const WrittenCategorySchema = z.enum([
  'medication-common',
  'oral',
  'im',
  'sc',
  'id',
  'topical',
  'iv',
  'transfusion',
]);

export const WrittenQuestionTypeSchema = z.enum([
  'enumeration',
  'short_answer',
  'descriptive',
  'comparison',
  'calculation',
  'case_based',
]);

export const WrittenTopicMetaFileSchema = z.array(
  z
    .object({
      topicId: z.string().min(1),
      category: WrittenCategorySchema,
      questionType: WrittenQuestionTypeSchema,
      status: AnnotationStatusSchema,
    })
    .strict(),
);

export const CalculationTemplatesFileSchema = z.array(
  z
    .object({
      key: z.string().min(1),
      label: z.string().min(1),
      topicId: z.string().min(1).nullable(),
      relatedItemIds: z.array(z.string().min(1)),
      /** source_formula: 자료집에 공식이 있음 / no_source_formula: 공식이 자료집에 없어 아직 만들지 않음 */
      formulaStatus: z.enum(['source_formula', 'no_source_formula']),
      inputs: z.array(z.object({ key: z.string().min(1), unit: z.string().min(1) }).strict()),
      resultUnit: z.string().min(1).nullable(),
      roundingStatus: z.enum(['question_dependent', 'not_applicable']),
    })
    .strict(),
);

export const SourceDifferencesFileSchema = z.array(
  z
    .object({
      key: z.string().min(1),
      summary: z.string().min(1),
      checklistItemIds: z.array(z.string().min(1)).min(1),
      writtenTopicIds: z.array(z.string().min(1)).min(1),
      kind: z.enum(['different_standard', 'different_detail', 'terminology']),
      usage: z.string().min(1),
      needsConfirmation: z.boolean(),
      clinicalSafetyRelevant: z.boolean(),
    })
    .strict(),
);

export const SkillMetaFileSchema = z.array(
  z
    .object({
      skillId: z.string().min(1),
      nameStatus: z.enum(['as_transcribed', 'needs_confirmation']),
      durationStatus: z.enum(['from_source', 'not_in_source']),
      reviewNote: z.string().nullable(),
    })
    .strict(),
);

/** 실습별 주사부위 정리(학습용 모음). 원문은 ID로만 참조하고, quote는 그 행 원문에 그대로 있어야 한다 */
const SiteQuoteSchema = z.object({ itemId: z.string().min(1), quote: z.string().min(1) }).strict();
export const InjectionSitesFileSchema = z
  .object({
    skills: z.array(
      z
        .object({
          skillId: z.string().min(1),
          summary: z.object({ site: SiteQuoteSchema, angle: SiteQuoteSchema, cleanse: SiteQuoteSchema }).strict(),
          itemIds: z.array(z.string().min(1)).min(1),
          writtenTopicIds: z.array(z.string().min(1)),
        })
        .strict(),
    ),
    noSiteSkillIds: z.array(z.string().min(1)),
    /** 학습용 비교 메모(원문 아님). 화면에서 원문과 구분해 보인다 */
    memos: z.array(z.string().min(1)),
  })
  .strict();
