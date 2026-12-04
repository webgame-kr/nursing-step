import type { GradingMode, RuleStatus2 } from '../../schemas/grading-rule.schema';
import type { NumericOutcome } from './numeric-validator';
import type { RelationshipOutcome } from './relationship-matcher';

/** 채점 결과 상태 */
export type GradingStatus =
  | 'correct'
  | 'partial'
  | 'incorrect'
  | 'unanswered'
  /** 자동 판단 불확실 → 사용자가 원문과 비교해 판정 */
  | 'uncertain'
  /** 이 상황에서는 적용되지 않는 항목 */
  | 'not_applicable'
  /** 채점 규칙 미작성 또는 임상 안전 검토 보류 */
  | 'ungraded';

export const GRADING_STATUS_LABELS: Record<GradingStatus, string> = {
  correct: '완전 정답',
  partial: '부분 정답',
  incorrect: '오답',
  unanswered: '미응답',
  uncertain: '검토 필요',
  not_applicable: '해당 없음',
  ungraded: '미채점',
};

/** 연습용 점수(웹 학습용, 학교 공식 기준 아님). null은 판정 보류 또는 평가 제외 */
export const PRACTICE_SCORE: Record<GradingStatus, number | null> = {
  correct: 2,
  partial: 1,
  incorrect: 0,
  unanswered: 0,
  uncertain: null,
  not_applicable: null,
  ungraded: null,
};
export const MAX_PRACTICE_SCORE = 2;

export interface ConceptRef {
  id: string;
  label: string;
  sourceExcerpt: string;
  critical: boolean;
  /** 답안에서 찾은 표현(compact) */
  matchedText?: string;
}

export interface NumericError {
  ruleId: string;
  label: string;
  outcome: Exclude<NumericOutcome, 'ok' | 'not_applicable'>;
  expected: string;
  found?: string;
  critical: boolean;
  sourceExcerpt: string;
}

export interface ContradictionError {
  ruleId: string;
  label: string;
  severity: 'minor' | 'major' | 'critical';
  matchedText: string;
  sourceExcerpt: string;
  uncertain: boolean;
  /** 개념의 긍정·부정이 원문과 반대로 나온 경우 개념 ID */
  conceptId?: string;
}

export interface RelationshipError {
  ruleId: string;
  label: string;
  outcome: Exclude<RelationshipOutcome, 'ok' | 'not_applicable'>;
  detail?: string;
  critical: boolean;
  sourceExcerpt: string;
}

export interface VerbatimDiffPart {
  type: 'same' | 'missing' | 'extra';
  text: string;
}

export type EMRFieldOutcome =
  | 'ok'
  | 'missing'
  /** 항목 이름만 쓰고 실제 값이 없음 */
  | 'label_only'
  /** 사례와 다른 값 */
  | 'mismatch'
  | 'wrong_unit'
  | 'unit_missing'
  /** 이 사례에 해당하지 않는 조건부 항목을 기록함 */
  | 'not_applicable_recorded'
  | 'not_applicable'
  | 'uncertain';

export interface EMRFieldResult {
  fieldId: string;
  label: string;
  conditional: boolean;
  outcome: EMRFieldOutcome;
  expected?: string;
  found?: string;
}

export type GradingKind = 'checklist' | 'written' | 'emr_recall' | 'emr_case';

export interface GradingResult {
  kind: GradingKind;
  /** 체크리스트 항목 ID, 수기 주제 ID, EMR이면 실습 ID */
  itemId: string;
  status: GradingStatus;
  mode: GradingMode;
  originalAnswer: string;
  normalizedAnswer: string;
  /** 원문(모범답안). 원문 텍스트 그대로 */
  referenceAnswer: string;
  matchedConcepts: ConceptRef[];
  missingConcepts: ConceptRef[];
  /** 원문과 반대로 쓴 개념 */
  incorrectConcepts: ConceptRef[];
  notApplicableConcepts: ConceptRef[];
  numericErrors: NumericError[];
  contradictionErrors: ContradictionError[];
  relationshipErrors: RelationshipError[];
  /** 어떤 개념에도 연결되지 않은 문장(정보용, 감점 아님) */
  extraStatements: string[];
  /** 검토 필요 사유 */
  uncertainReasons: string[];
  feedback: string[];
  practiceScore: number | null;
  maxPracticeScore: number;
  requiresManualReview: boolean;
  /** 핵심 개념 충족률(0~1, 가중치 반영). 규칙이 없으면 null */
  conceptCoverage: number | null;
  /** 원문 유사도(0~1). near_verbatim에서는 차이도 함께 */
  verbatimSimilarity: number | null;
  verbatimDiff?: VerbatimDiffPart[];
  gradingRuleVersion: string | null;
  ruleStatus: RuleStatus2 | 'not_authored';
  /** 웹 학습용 연습 점수이며 학교 공식 점수가 아님 */
  scoreDisclaimer: string;
  /** EMR 채점일 때 항목별 결과 */
  fieldResults?: EMRFieldResult[];
}

export const SCORE_DISCLAIMER = '웹 학습용 연습 점수입니다. 학교 공식 채점 기준이 아닙니다.';

/** 사용자가 원문과 비교해 직접 내린 판정. 자동 채점 결과와 따로 저장하며 별칭 사전에 자동 반영하지 않는다. */
export interface SelfJudgement {
  itemId: string;
  kind: GradingKind;
  automaticStatus: GradingStatus;
  userStatus: Exclude<GradingStatus, 'uncertain' | 'ungraded'>;
  answer: string;
  judgedAt: string;
}
