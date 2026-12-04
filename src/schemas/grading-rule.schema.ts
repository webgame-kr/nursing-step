import { z } from 'zod';

/**
 * STEP 2 채점 규칙 스키마.
 *
 * 규칙 파일은 src/data/grading-rules/ 아래에만 둔다(단일 관리 경로).
 * 원본 DB의 grading 필드는 STEP 1 보존 대상이라 바꾸지 않고, 채점 엔진은 이 규칙 파일만 읽는다.
 *
 * 표현(expression) 문법 — 띄어쓰기·문장부호를 지운 답안(compact)에 대해 검사한다.
 * - 일반 글자: 그대로 포함되어야 한다. 동사는 어간만 쓴다("씻는다" → "씻").
 * - `*`: 사이에 최대 12글자가 끼어도 된다. 예: "손*씻" → "손을 깨끗이 씻"
 * - `{별칭ID}`: src/data/aliases/의 별칭 묶음 하나로 바뀐다. 전역 치환이 아니라 그 자리에서만 쓴다.
 */

const ID = z.string().regex(/^[a-z0-9][a-z0-9-]*$/, '소문자·숫자·하이픈만 쓴다');
const Expression = z.string().min(1);
/** 조건 키. 앞에 `!`를 붙이면 "그 조건이 아닐 때"다. */
const ConditionRef = z.string().regex(/^!?[a-z0-9][a-z0-9_]*$/);

export const GradingModeSchema = z.enum(['concept', 'strict_semantic', 'near_verbatim']);

export const ConceptRuleSchema = z
  .object({
    id: ID,
    label: z.string().min(1),
    acceptedExpressions: z.array(Expression).min(1),
    /** 필수 개념인지. optionalConcepts 안에서는 false여야 한다. */
    required: z.boolean(),
    /** 핵심 행동인지. 핵심 개념이 빠지거나 반대이면 오답이다. */
    critical: z.boolean(),
    /** 개념 충족률 계산용 가중치. 생략하면 핵심 2, 나머지 1. */
    weight: z.number().positive().optional(),
    /** any_expression(기본): 표현 중 하나 / all_expressions: 표현 전부 */
    matchStrategy: z.enum(['any_expression', 'all_expressions']).optional(),
    /** affirmative(기본): 하는 행동 / negative: 원문이 "하지 않는다"인 행동 */
    polarity: z.enum(['affirmative', 'negative']).optional(),
    /** 근거가 되는 원문 일부. 원문에 실제로 있어야 한다(검증 스크립트가 확인). */
    sourceExcerpt: z.string().min(1),
    /** 이 개념이 적용되는 조건. 항목의 conditionalRules에 선언된 키만 쓴다. */
    appliesWhen: ConditionRef.optional(),
    /**
     * 원문 암기 시험(상황 없음)에서만 평가하는 개념.
     * 예: "단, 무의식 대상자의 경우 …" — 원문을 외울 때는 써야 하지만, 상황이 주어진 시험에서는 조건 문구 자체를 쓸 필요가 없다.
     */
    recallOnly: z.boolean().optional(),
    missingFeedback: z.string().min(1).optional(),
  })
  .strict();

export const NumericRuleSchema = z
  .object({
    id: ID,
    label: z.string().min(1),
    kind: z.enum(['exact', 'range', 'minimum', 'maximum']),
    value: z.number().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    /** 표준 단위(numeric-parser의 UNIT_DIMENSIONS 키) */
    unit: z.string().min(1),
    /** 원문의 "약·가량·정도"처럼 허용 오차가 있는 경우만 */
    tolerance: z.number().nonnegative().optional(),
    /** 이 수치가 무엇의 값인지 알려주는 주변 표현. 같은 절 또는 15글자 안에 있어야 연결된 것으로 본다. */
    contextExpressions: z.array(Expression),
    /** true면 주변 표현과 연결되지 않은 수치는 인정하지 않는다(희석 과정처럼 숫자가 여러 개일 때). */
    bindingRequired: z.boolean().optional(),
    /**
     * minimum·maximum 규칙에서 조건을 만족하는 다른 값도 인정할지.
     * 행동 요건("적어도 30초 닦는다" → 1분도 맞음)이면 true. 외워야 할 기준값("1cm 이상이면 양성")이면 생략(같은 값만 인정).
     */
    acceptSatisfyingValue: z.boolean().optional(),
    critical: z.boolean(),
    sourceExcerpt: z.string().min(1),
    appliesWhen: ConditionRef.optional(),
  })
  .strict()
  .refine((r) => (r.kind === 'range' ? r.min !== undefined && r.max !== undefined : r.value !== undefined), {
    message: 'range는 min/max, 나머지는 value가 필요하다',
  });

export const ContradictionRuleSchema = z
  .object({
    id: ID,
    label: z.string().min(1),
    /** 부정되지 않은 채로 나오면 반대 행동이다. */
    expressions: z.array(Expression).min(1),
    /** 있으면 같은 절에 함께 나올 때만 반대 행동으로 본다. */
    contextExpressions: z.array(Expression).optional(),
    severity: z.enum(['minor', 'major', 'critical']),
    /** 왜 반대 행동인지, 원문 근거 */
    sourceExcerpt: z.string().min(1),
    appliesWhen: ConditionRef.optional(),
  })
  .strict();

/** OR: 여러 대체 표현 개념 중 minMatches개 이상 충족 */
export const AlternativeGroupSchema = z
  .object({
    id: ID,
    label: z.string().min(1),
    conceptIds: z.array(ID).min(2),
    minMatches: z.number().int().positive(),
    required: z.boolean(),
    critical: z.boolean(),
    sourceExcerpt: z.string().min(1),
  })
  .strict();

/**
 * 항목이 쓰는 조건 선언.
 * whenUnknown: 상황이 주어지지 않은 원문 암기 시험에서의 처리.
 * - required: 원문에 있는 조건부 설명이므로 학습 대상으로 평가한다
 * - optional: 빠져도 감점하지 않는다
 */
export const ConditionalRuleSchema = z
  .object({
    conditionKey: z.string().regex(/^[a-z0-9][a-z0-9_]*$/),
    whenUnknown: z.enum(['required', 'optional']),
    sourceExcerpt: z.string().min(1),
  })
  .strict();

/**
 * 관계 규칙.
 * - co_occurrence: 주어 표현과 목적 표현이 같은 절에 함께 나와야 한다(대상 연결). forbidden이 같은 절에 있으면 연결 오류.
 * - ordered: 주어 표현이 목적 표현보다 먼저 나와야 한다(답안 안의 순서).
 */
export const RelationshipRuleSchema = z
  .object({
    id: ID,
    label: z.string().min(1),
    kind: z.enum(['co_occurrence', 'ordered']),
    subjectExpressions: z.array(Expression).min(1),
    objectExpressions: z.array(Expression).min(1),
    forbiddenObjectExpressions: z.array(Expression).optional(),
    critical: z.boolean(),
    sourceExcerpt: z.string().min(1),
    appliesWhen: ConditionRef.optional(),
  })
  .strict();

export const RuleStatusSchema = z.enum(['draft', 'review_required', 'clinical_hold', 'validated']);

/** 체크리스트·수기 규칙이 공유하는 채점 본체 */
const RuleBodyShape = {
  status: RuleStatusSchema,
  version: z.string().min(1),
  requiredConcepts: z.array(ConceptRuleSchema),
  optionalConcepts: z.array(ConceptRuleSchema),
  numericRules: z.array(NumericRuleSchema),
  contradictions: z.array(ContradictionRuleSchema),
  alternativeGroups: z.array(AlternativeGroupSchema),
  conditionalRules: z.array(ConditionalRuleSchema),
  relationshipRules: z.array(RelationshipRuleSchema),
  /** 교수 확인이 필요한 점, 판단 근거 */
  reviewNotes: z.array(z.string().min(1)).optional(),
};

export const ChecklistGradingRuleSchema = z
  .object({
    itemId: z.string().min(1),
    /** 이 조건이 거짓인 상황에서는 항목 전체가 해당 없음(예: 물약 상황의 알약 준비 행). */
    itemCondition: ConditionRef.optional(),
    ...RuleBodyShape,
  })
  .strict();

export const ChecklistRuleFileSchema = z
  .object({
    skillId: z.string().min(1),
    version: z.string().min(1),
    authoredFrom: z.literal('checklist_original_text'),
    rules: z.array(ChecklistGradingRuleSchema).min(1),
  })
  .strict();

export const ConditionDefinitionSchema = z
  .object({
    key: z.string().regex(/^[a-z0-9][a-z0-9_]*$/),
    label: z.string().min(1),
    /** 같은 묶음의 조건은 시험 상황에서 하나만 참일 수 있다(예: 알약/물약). */
    exclusiveGroup: z.string().min(1).optional(),
    sourceItemIds: z.array(z.string().min(1)).min(1),
    description: z.string().min(1),
  })
  .strict();

export const ConditionsFileSchema = z.object({ conditions: z.array(ConditionDefinitionSchema).min(1) }).strict();

export const AliasGroupSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9.-]*$/),
    label: z.string().min(1),
    /** 같은 뜻으로 인정하는 표현. 표현 문법(`*`) 사용 가능, `{}` 중첩 불가. */
    terms: z.array(z.string().min(1).refine((t) => !t.includes('{'), '별칭 안에서 다른 별칭을 부를 수 없다')).min(1),
    /** 이 묶음과 섞으면 안 되는 묶음(문서화와 검증용) */
    distinctFrom: z.array(z.string().min(1)).optional(),
    note: z.string().min(1).optional(),
  })
  .strict();

export const AliasFileSchema = z
  .object({
    domain: z.string().min(1),
    groups: z.array(AliasGroupSchema),
  })
  .strict();

// ── 수기 시험 ──

export const WrittenQuestionKindSchema = z.enum(['short', 'list', 'descriptive', 'comparison', 'calculation', 'case']);

export const CalculationSpecSchema = z
  .object({
    kind: z.literal('drops_per_minute'),
    /** 반올림 기준. any는 내림·반올림·올림 모두 인정 */
    rounding: z.enum(['round', 'floor', 'ceil', 'one_decimal', 'any']),
    /** 최종값 허용 오차(방울/분) */
    tolerance: z.number().nonnegative(),
    resultUnit: z.literal('gtt/min'),
    formulaConceptIds: z.array(ID),
    sourceExcerpt: z.string().min(1),
  })
  .strict();

export const WrittenGradingRuleSchema = z
  .object({
    topicId: z.string().min(1),
    questionKind: WrittenQuestionKindSchema,
    /** list: 필수 개념 중 몇 개를 써야 완전 정답인지. all이면 전부 */
    listPolicy: z.object({ requiredCount: z.union([z.number().int().positive(), z.literal('all')]) }).strict().optional(),
    calculation: CalculationSpecSchema.optional(),
    ...RuleBodyShape,
  })
  .strict();

export const WrittenRuleFileSchema = z
  .object({
    version: z.string().min(1),
    authoredFrom: z.literal('written_original_text'),
    rules: z.array(WrittenGradingRuleSchema).min(1),
  })
  .strict();

// ── EMR ──

/**
 * EMR 기록 항목 규칙. 항목 이름·별칭 원본은 src/data/emr/<id>.json(fieldRules)에 있고,
 * 여기에는 원본에 없는 채점용 표현만 덧붙인다(중복 저장 금지).
 */
export const EMRFieldGradingSchema = z
  .object({
    fieldId: ID,
    /** src/data/emr/<id>.json의 fieldRules[].label과 정확히 같아야 한다 */
    sourceLabel: z.string().min(1),
    extraExpressions: z.array(Expression),
    /** 사례 기반 시험에서 이 항목에 들어갈 값의 종류 */
    valueKind: z.enum(['text', 'quantity', 'time', 'signature', 'presence']),
    /** 조건부 항목이 적용되는 조건 키 */
    conditionKey: z.string().regex(/^[a-z0-9][a-z0-9_]*$/).optional(),
  })
  .strict();

export const EMRRuleFileSchema = z
  .object({
    skillId: z.string().min(1),
    version: z.string().min(1),
    status: RuleStatusSchema,
    /** 원문이 기록 순서를 요구하는지. 현재 자료집에는 순서 요구가 없다. */
    orderMatters: z.literal(false),
    fields: z.array(EMRFieldGradingSchema).min(1),
    reviewNotes: z.array(z.string().min(1)).optional(),
  })
  .strict();

export type GradingMode = z.infer<typeof GradingModeSchema>;
export type ConceptRule = z.infer<typeof ConceptRuleSchema>;
export type NumericRule = z.infer<typeof NumericRuleSchema>;
export type ContradictionRule = z.infer<typeof ContradictionRuleSchema>;
export type AlternativeGroup = z.infer<typeof AlternativeGroupSchema>;
export type ConditionalRule = z.infer<typeof ConditionalRuleSchema>;
export type RelationshipRule = z.infer<typeof RelationshipRuleSchema>;
export type RuleStatus2 = z.infer<typeof RuleStatusSchema>;
export type ChecklistGradingRule = z.infer<typeof ChecklistGradingRuleSchema>;
export type ChecklistRuleFile = z.infer<typeof ChecklistRuleFileSchema>;
export type ConditionDefinition = z.infer<typeof ConditionDefinitionSchema>;
export type AliasGroup = z.infer<typeof AliasGroupSchema>;
export type AliasFile = z.infer<typeof AliasFileSchema>;
export type WrittenGradingRule = z.infer<typeof WrittenGradingRuleSchema>;
export type WrittenRuleFile = z.infer<typeof WrittenRuleFileSchema>;
export type EMRFieldGrading = z.infer<typeof EMRFieldGradingSchema>;
export type EMRRuleFile = z.infer<typeof EMRRuleFileSchema>;

/** 채점 본체(체크리스트·수기 공통) */
export type RuleBody = Pick<
  ChecklistGradingRule,
  | 'status'
  | 'version'
  | 'requiredConcepts'
  | 'optionalConcepts'
  | 'numericRules'
  | 'contradictions'
  | 'alternativeGroups'
  | 'conditionalRules'
  | 'relationshipRules'
  | 'reviewNotes'
>;
