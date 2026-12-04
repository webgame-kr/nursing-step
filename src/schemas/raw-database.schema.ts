import { z } from 'zod';

/**
 * data/raw/nursing_step_database.json(schemaVersion 1.0.0)의 실제 필드를 그대로 따르는 Zod 스키마.
 * 모양만 확인하고 값은 바꾸지 않는다. 모르는 키가 생기면 실패하도록 strict()를 쓴다.
 * 관계(참조 무결성, 순서 연속성 등)는 src/data/validation/validate-database.ts에서 검사한다.
 */

export const SourceReferenceSchema = z.object({ image: z.string().min(1), page: z.number().int().positive() }).strict();

export const SourceImageSchema = z
  .object({
    image: z.string().min(1),
    page: z.number().int().positive(),
    pageNumberStatus: z.enum(['visible', 'inferred_from_sequence']),
    kind: z.enum(['checklist_or_rubric', 'written_study']),
  })
  .strict();

export const RequiredConceptSchema = z
  .object({ label: z.string().min(1), acceptedExpressions: z.array(z.string().min(1)).min(1) })
  .strict();

/** 수치 조건. value(단일값) 또는 min/max(범위). 현재 원본에는 값이 하나도 없다. */
export const NumericConstraintSchema = z
  .object({
    label: z.string().min(1),
    unit: z.string().min(1),
    value: z.number().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    tolerance: z.number().nonnegative().optional(),
  })
  .strict()
  .refine((c) => c.value !== undefined || (c.min !== undefined && c.max !== undefined), {
    message: 'numericConstraint에는 value 또는 min/max가 필요하다',
  });

/** 반대 표현 규칙. 원본에서는 문자열이다. */
export const ContradictionRuleSchema = z.string().min(1);

/** validated는 아직 원본에 없지만, 교수 검토를 마친 규칙에 쓸 상태로 미리 허용한다. */
export const RuleStatusSchema = z.enum([
  'draft_rule',
  'requires_concept_rule_authoring',
  'hold_for_clinical_review',
  'validated',
]);

export const GradingRuleSchema = z
  .object({
    status: RuleStatusSchema,
    requiredConcepts: z.array(RequiredConceptSchema),
    numericConstraints: z.array(NumericConstraintSchema),
    contradictions: z.array(ContradictionRuleSchema),
  })
  .strict();

export const ChecklistItemTypeSchema = z.enum(['hand_hygiene_wash', 'hand_hygiene_rub', 'procedure', 'emr_record']);

export const ChecklistItemSchema = z
  .object({
    id: z.string().min(1),
    /** 원본 번호. 3-1, 2-1처럼 숫자가 아니므로 문자열로 다룬다. 정렬에는 order를 쓴다. */
    number: z.string().min(1),
    order: z.number().int().positive(),
    originalText: z.string().min(1),
    source: SourceReferenceSchema,
    verificationStatus: z.literal('transcribed_from_photo'),
    grading: GradingRuleSchema,
    type: ChecklistItemTypeSchema,
    branchGroup: z.string().min(1).optional(),
    branchActivation: z.literal('scenario_dependent_review_required').optional(),
    condition: z.string().min(1).optional(),
    section: z.string().min(1).optional(),
  })
  .strict();

export const EMRFieldRuleSchema = z
  .object({
    label: z.string().min(1),
    aliases: z.array(z.string().min(1)),
    conditional: z.boolean(),
    status: z.literal('draft_aliases_review_required'),
  })
  .strict();

export const EMRDefinitionSchema = z
  .object({
    checklistItemId: z.string().min(1),
    fields: z.array(z.string().min(1)).min(1),
    inputMode: z.literal('single_free_text'),
    hideFieldHints: z.literal(true),
    fieldRules: z.array(EMRFieldRuleSchema).min(1),
  })
  .strict();

export const RubricItemSchema = z
  .object({
    id: z.string().min(1),
    number: z.number().int().positive(),
    originalText: z.string().min(1),
    source: SourceReferenceSchema,
    knowledgeTopics: z.array(z.string().min(1)).optional(),
  })
  .strict();

export const SkillRubricSchema = z
  .object({
    scoreOptions: z.array(z.number().int()),
    scoreMeaningStatus: z.literal('not_specified_in_source'),
    PO2: z.object({ checklistItemIds: z.array(z.string().min(1)) }).strict(),
    /** null = 자료집에 평가 페이지가 없음. 다른 실습 평가표로 채우지 않는다. */
    PO1: z.array(RubricItemSchema).nullable(),
    PO5: z.array(RubricItemSchema).nullable(),
  })
  .strict();

/** 실습 하나에서 emr·rubric을 뺀 부분. 정규화 데이터의 skills/<id>.json 모양이다. */
export const SkillCoreSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    /** null = 자료집에 제한 시간 미기재. 임의로 채우지 않는다. */
    durationMinutes: z.number().int().positive().nullable(),
    durationScope: z.string().min(1),
    checklist: z.array(ChecklistItemSchema).min(1),
    po1KnowledgeTopics: z.array(z.string().min(1)).nullable(),
    notes: z.array(z.string()),
    numberedMainItemCount: z.number().int().positive(),
    actualChecklistRowCount: z.number().int().positive(),
    sourceImages: z.array(z.string().min(1)).min(1),
    writtenTopicIds: z.array(z.string().min(1)),
  })
  .strict();

export const RawSkillSchema = SkillCoreSchema.extend({ emr: EMRDefinitionSchema, rubric: SkillRubricSchema }).strict();

export const CalculationExampleSchema = z
  .object({
    volumeMl: z.number(),
    durationMinutes: z.number(),
    dropFactorGttPerMl: z.number(),
    exactResultGttPerMin: z.number(),
    printedResultGttPerMin: z.number(),
    roundingRule: z.string(),
  })
  .strict();

export const WrittenExamTopicSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    source: SourceReferenceSchema,
    relatedSkillIds: z.array(z.string().min(1)),
    originalText: z.string().min(1),
    /** 자료집을 바탕으로 만든 연습 문제. 학교 기출이 아니다. */
    practicePrompt: z.string().min(1),
    practicePromptStatus: z.literal('generated_from_source_not_official_question'),
    flags: z.array(z.string()),
    gradingStatus: RuleStatusSchema,
    answerSource: z.literal('originalText'),
    calculationExample: CalculationExampleSchema.optional(),
  })
  .strict();

export const WrittenExamSchema = z
  .object({
    sourceType: z.string().min(1),
    sourcePages: z.array(z.number().int().positive()),
    questionPolicy: z.string().min(1),
    topics: z.array(WrittenExamTopicSchema).min(1),
  })
  .strict();

export const HandwrittenAnnotationSchema = z
  .object({
    skillId: z.string().min(1),
    item: z.string().min(1),
    text: z.string().min(1),
    status: z.string().min(1),
    source: z.string().min(1),
  })
  .strict();

export const GradingModeSchema = z.enum(['concept', 'strict_semantic', 'near_verbatim']);

export const LearningSettingsSchema = z
  .object({
    defaultGradingMode: GradingModeSchema,
    gradingModes: z.array(GradingModeSchema),
    emrAnswerMode: z.literal('single_blank_textarea'),
    hideEmrFieldNamesBeforeSubmit: z.literal(true),
    noOfficialExamQuestionsInvented: z.literal(true),
    noActualPatientData: z.literal(true),
  })
  .strict();

export const SourcePolicySchema = z
  .object({ basis: z.string(), transcription: z.string(), clinicalUse: z.string(), redistribution: z.string() })
  .strict();

/** 원본에 적혀 있는 자체 검증 기록. 참고용일 뿐, 이 값을 읽고 검증 성공으로 판단하지 않는다. */
export const DeclaredValidationSchema = z
  .object({
    structuralChecks: z.string(),
    manualIndependentProofreading: z.string(),
    sourceImageCount: z.number().int(),
    skillCount: z.number().int(),
    checklistRowCount: z.number().int(),
    writtenTopicCount: z.number().int(),
    rubricAvailableSkillCount: z.number().int(),
    countsBySkill: z.record(z.number().int()),
  })
  .strict();

export const RawDatabaseSchema = z
  .object({
    schemaVersion: z.string().min(1),
    project: z.literal('NURSING STEP'),
    language: z.literal('ko-KR'),
    sourcePolicy: SourcePolicySchema,
    sources: z.array(SourceImageSchema).min(1),
    skills: z.array(RawSkillSchema).min(1),
    writtenExam: WrittenExamSchema,
    handwrittenAnnotations: z.array(HandwrittenAnnotationSchema),
    reviewIssues: z.array(z.string().min(1)),
    settings: LearningSettingsSchema,
    validation: DeclaredValidationSchema,
  })
  .strict();
