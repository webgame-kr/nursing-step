import { z } from 'zod';

/**
 * 사례 기반 EMR 작성(STEP 4 MODE D) 사례 형식. docs/EMR_SCENARIO_SCHEMA.md 참고.
 * 사례는 모두 가상이다. 실제 환자 정보를 쓰지 않는다.
 *
 * reviewStatus
 * - verified: 교수 검토로 임상 안전·처방 적절성이 확인된 사례. 자동 채점. (현재 없음)
 * - abstract_practice: 약물명이 추상(약물A 등)이고 값에 임상 근거가 없는 기록값 옮겨 쓰기 연습.
 *   채점은 "사례에 적힌 사실을 기록에 맞게 옮겼는가"만 본다(임상 적절성 판단 없음). 자동 채점.
 * - needs_review: 실제 제제·임상 수치가 들어가 검토가 필요한 사례. 자동 채점하지 않는다(제출 뒤 참고 기록만 보임).
 */

export const EMR_SCENARIO_REVIEW_STATUSES = ['verified', 'abstract_practice', 'needs_review'] as const;
export type EMRScenarioReviewStatus = (typeof EMR_SCENARIO_REVIEW_STATUSES)[number];

const ExpectedValueSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), display: z.string().min(1), expressions: z.array(z.string().min(1)).min(1), conflicting: z.array(z.string().min(1)).optional() }),
  z.object({
    kind: z.literal('quantity'),
    display: z.string().min(1),
    value: z.number(),
    unit: z.string().min(1),
    contextExpressions: z.array(z.string().min(1)).optional(),
  }),
  z.object({ kind: z.literal('time'), display: z.string().min(1), hour: z.number().int().min(0).max(23), minute: z.number().int().min(0).max(59) }),
  z.object({ kind: z.literal('signature'), display: z.string().min(1), expressions: z.array(z.string().min(1)).min(1) }),
  z.object({ kind: z.literal('presence'), display: z.string().min(1), expressions: z.array(z.string().min(1)).min(1) }),
]);

const EventSchema = z.object({
  /** HH:MM(사례 안의 시각). 없으면 시각 없는 사건 */
  time: z.string().regex(/^\d{2}:\d{2}$/).optional(),
  text: z.string().min(1),
});

const ProcedureEventSchema = EventSchema.extend({
  /** 실제로 한 행동인가. false면 "하지 않은 행동"(기록하면 오류) */
  performed: z.boolean(),
  /** performed=false일 때 기록에서 찾을 표현 */
  key: z.string().optional(),
  label: z.string().optional(),
  expressions: z.array(z.string().min(1)).optional(),
});

const ObservationEventSchema = EventSchema.extend({
  /** 수혈 등에서 관찰 시점(전·중·후). 아직 관찰하지 않은 시점은 사례에 넣지 않는다 */
  phase: z.enum(['before', 'during', 'after']).optional(),
});

export const EMRScenarioSchema = z.object({
  scenarioId: z.string().regex(/^[a-z0-9-]+$/),
  skillId: z.string().min(1),
  scenarioVersion: z.string().min(1),
  /** fictional_practice: 가상 연습 사례 · school_case: 학교 제공 사례(현재 없음) */
  sourceType: z.enum(['fictional_practice', 'school_case']),
  sourceReference: z.string().min(1),
  reviewStatus: z.enum(EMR_SCENARIO_REVIEW_STATUSES),
  reviewNote: z.string().min(1),
  title: z.string().min(1),
  patientContext: z.object({
    /** 가상 이름 */
    name: z.string().min(1),
    summary: z.string().min(1),
  }),
  /** 처방지(가상). 줄 단위 원문처럼 보여준다 */
  medicationOrder: z.array(z.string().min(1)),
  procedureEvents: z.array(ProcedureEventSchema),
  observationEvents: z.array(ObservationEventSchema),
  recordingAuthor: z.object({ name: z.string().min(1), role: z.string().min(1) }),
  /** 조건부 기록 조건(prn_medication, medication_not_given, glucose_measured …) */
  applicableConditions: z.record(z.boolean()),
  /** fieldId → 기대 기록값(STEP 2 gradeEMRCase 형식) */
  expectedRecordValues: z.record(ExpectedValueSchema),
  /** 사례에서 관찰되지 않은 반응(기록하면 '확인되지 않은 기록') */
  unconfirmedReactions: z.array(z.object({ label: z.string().min(1), expressions: z.array(z.string().min(1)).min(1) })).default([]),
  /** 사례 기반 참고 기록(제출 뒤에만 보임) */
  referenceNote: z.string().min(1),
});

export type EMRScenario = z.infer<typeof EMRScenarioSchema>;

export const EMRScenarioFileSchema = z.object({
  version: z.string(),
  notice: z.string(),
  scenarios: z.array(EMRScenarioSchema),
});
