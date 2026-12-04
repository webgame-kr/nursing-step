import type { GradingMode } from '../../schemas/grading-rule.schema';
import type { GradingStatus } from '../grading';

/**
 * 학습·실전 테스트 공통 타입. 화면(React)은 이 타입과 src/engine/learning의 함수만 쓴다.
 * 저장 형식은 docs/SESSION_SCHEMA.md에 적었다. 형식을 바꾸면 STORAGE_VERSION을 올리고 이전 형식은 버린다(학습 기록 손실 안내).
 */

export type StudyMode =
  /** A 원문 학습 */
  | 'original'
  /** B 가리기 암기 */
  | 'cover'
  /** C 다음 행동 선택 */
  | 'next_choice'
  /** D 전체 순서 조립 */
  | 'assemble'
  /** E 세부사항 빈칸 */
  | 'blank'
  /** F 누락 항목 찾기 */
  | 'missing'
  /** G 단계별 자유서술 */
  | 'step_write'
  /** H 전체 자유서술 실전 */
  | 'full_write'
  // ── STEP 4 EMR (domain 'emr') ──
  /** EMR A 원문 학습 */
  | 'emr_reference'
  /** EMR B 기록 항목 가리기 암기(자기평가) */
  | 'emr_cover'
  /** EMR C 무힌트 기록 항목 자유서술 */
  | 'emr_recall'
  /** EMR D 사례 기반 EMR 작성 */
  | 'emr_case'
  // ── STEP 5 수기 (domain 'written') ──
  /** 수기 A 원문 학습 */
  | 'w_reference'
  /** 수기 B 가리기 암기(자기평가) */
  | 'w_cover'
  /** 수기 C 핵심 단어 빈칸 */
  | 'w_blank'
  /** 수기 D~F·H 자유서술 시험(주제·실습·전체·오답 범위) */
  | 'w_write'
  /** 수기 G 계산 문제 */
  | 'w_calc';

/** 학습 영역. 체크리스트(STEP 3) · EMR(STEP 4) · 수기(STEP 5) */
export type StudyDomain = 'checklist' | 'emr' | 'written';

export const DOMAIN_LABELS: Record<StudyDomain, string> = {
  checklist: '체크리스트',
  emr: 'EMR',
  written: '수기',
};

/** 수기 세션의 skillId 자리(수기 주제는 실습에 속하지 않을 수 있음. 예: 국소투약) */
export const WRITTEN_SCOPE_ID = 'written';

export type ModeGroup = 'order' | 'detail' | 'exam' | 'emr' | 'written';

export interface ModeInfo {
  mode: StudyMode;
  domain: StudyDomain;
  letter: string;
  label: string;
  group: ModeGroup;
  description: string;
  /** 고를 수 있는 난이도 */
  difficulties: Difficulty[];
  /** 범위 선택을 쓰는가(H는 실습 전체) */
  usesRange: boolean;
  /** 자동 채점(STEP 2 엔진)을 쓰는가 */
  autoGraded: boolean;
}

/** basic 기본 · advanced 심화 · expert 고급(빈칸) · exam 실전(정답 비공개) */
export type Difficulty = 'basic' | 'advanced' | 'expert' | 'exam';

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  basic: '기본',
  advanced: '심화',
  expert: '고급',
  exam: '실전',
};

export const MODE_INFO: Record<StudyMode, ModeInfo> = {
  original: {
    mode: 'original',
    domain: 'checklist',
    letter: 'A',
    label: '원문 학습',
    group: 'order',
    description: '체크리스트 원문을 순서대로 읽는다. 별표·완료 표시·글자 크기.',
    difficulties: ['basic'],
    usesRange: true,
    autoGraded: false,
  },
  cover: {
    mode: 'cover',
    domain: 'checklist',
    letter: 'B',
    label: '가리기 암기',
    group: 'order',
    description: '원문을 가리고 떠올린 뒤 펼쳐 스스로 평가한다(자기평가, 자동 채점 아님).',
    difficulties: ['basic'],
    usesRange: true,
    autoGraded: false,
  },
  next_choice: {
    mode: 'next_choice',
    domain: 'checklist',
    letter: 'C',
    label: '다음 행동 선택',
    group: 'order',
    description: '처음부터 끝까지 다음 행동을 고른다. 보기는 실제 체크리스트 행동만 쓴다.',
    difficulties: ['basic', 'advanced', 'exam'],
    usesRange: true,
    autoGraded: true,
  },
  assemble: {
    mode: 'assemble',
    domain: 'checklist',
    letter: 'D',
    label: '전체 순서 조립',
    group: 'order',
    description: '섞인 행동 카드를 순서대로 놓는다. 제출하면 전체 순서 채점.',
    difficulties: ['basic', 'exam'],
    usesRange: true,
    autoGraded: true,
  },
  blank: {
    mode: 'blank',
    domain: 'checklist',
    letter: 'E',
    label: '세부사항 빈칸',
    group: 'detail',
    description: '원문의 핵심 표현·수치를 빈칸으로 만들어 채운다. 채점 엔진으로 채점.',
    difficulties: ['basic', 'advanced', 'expert'],
    usesRange: true,
    autoGraded: true,
  },
  missing: {
    mode: 'missing',
    domain: 'checklist',
    letter: 'F',
    label: '누락 항목 찾기',
    group: 'detail',
    description: '빠진 행을 찾아 내용과 위치를 답한다.',
    difficulties: ['basic', 'advanced'],
    usesRange: true,
    autoGraded: true,
  },
  step_write: {
    mode: 'step_write',
    domain: 'checklist',
    letter: 'G',
    label: '단계별 자유서술',
    group: 'detail',
    description: '한 단계씩 직접 쓴다. 실전 단계는 목록으로 쓰고 제출 뒤 채점.',
    difficulties: ['basic', 'advanced', 'exam'],
    usesRange: true,
    autoGraded: true,
  },
  full_write: {
    mode: 'full_write',
    domain: 'checklist',
    letter: 'H',
    label: '전체 자유서술 실전',
    group: 'exam',
    description: '아무 힌트 없이 전체 수행 순서를 쓴다. 제출 뒤 전체 순서 채점.',
    difficulties: ['exam'],
    usesRange: false,
    autoGraded: true,
  },
  emr_reference: {
    mode: 'emr_reference',
    domain: 'emr',
    letter: 'A',
    label: 'EMR 원문 학습',
    group: 'emr',
    description: '실습별 EMR 원문과 기록 요소를 읽는다. 별표·완료 표시.',
    difficulties: ['basic'],
    usesRange: false,
    autoGraded: false,
  },
  emr_cover: {
    mode: 'emr_cover',
    domain: 'emr',
    letter: 'B',
    label: '기록 항목 가리기 암기',
    group: 'emr',
    description: '항목·개수를 가린 채 떠올린 뒤 공개해 스스로 평가한다(자기평가).',
    difficulties: ['basic'],
    usesRange: false,
    autoGraded: false,
  },
  emr_recall: {
    mode: 'emr_recall',
    domain: 'emr',
    letter: 'C',
    label: '무힌트 기록 항목 쓰기',
    group: 'emr',
    description: '빈 입력란 하나에 기록 항목을 모두 쓴다. 항목 이름·개수 힌트 없음.',
    difficulties: ['exam'],
    usesRange: false,
    autoGraded: true,
  },
  emr_case: {
    mode: 'emr_case',
    domain: 'emr',
    letter: 'D',
    label: '사례 기반 EMR 작성',
    group: 'emr',
    description: '가상 사례를 보고 빈 Nursing Note 하나에 실제 기록을 쓴다.',
    difficulties: ['exam'],
    usesRange: false,
    autoGraded: true,
  },
  w_reference: {
    mode: 'w_reference',
    domain: 'written',
    letter: 'A',
    label: '수기 원문 학습',
    group: 'written',
    description: '자료집 수기 원문 전체를 읽는다. 별표·완료 표시.',
    difficulties: ['basic'],
    usesRange: true,
    autoGraded: false,
  },
  w_cover: {
    mode: 'w_cover',
    domain: 'written',
    letter: 'B',
    label: '수기 가리기 암기',
    group: 'written',
    description: '문제를 보고 떠올린 뒤 원문을 펼쳐 스스로 평가한다(자기평가).',
    difficulties: ['basic'],
    usesRange: true,
    autoGraded: false,
  },
  w_blank: {
    mode: 'w_blank',
    domain: 'written',
    letter: 'C',
    label: '핵심 단어 빈칸',
    group: 'written',
    description: '원문에 실제로 있는 핵심 단어·수치를 가리고 채운다.',
    difficulties: ['basic', 'advanced'],
    usesRange: true,
    autoGraded: true,
  },
  w_write: {
    mode: 'w_write',
    domain: 'written',
    letter: 'D',
    label: '수기 자유서술 시험',
    group: 'written',
    description: '주제·실습·전체·오답 범위로 문제마다 빈 입력란 하나에 쓴다. 제출 뒤 채점.',
    difficulties: ['advanced', 'exam'],
    usesRange: true,
    autoGraded: true,
  },
  w_calc: {
    mode: 'w_calc',
    domain: 'written',
    letter: 'G',
    label: '계산 문제',
    group: 'written',
    description: '자료집 주입속도 공식 기반 계산 연습(원문 예시 + 수치 바꾼 연습 문제).',
    difficulties: ['advanced', 'exam'],
    usesRange: false,
    autoGraded: true,
  },
};

/** 체크리스트 모드 순서(실습 상세 화면) */
export const MODE_ORDER: StudyMode[] = ['original', 'cover', 'next_choice', 'assemble', 'blank', 'missing', 'step_write', 'full_write'];
export const EMR_MODE_ORDER: StudyMode[] = ['emr_reference', 'emr_cover', 'emr_recall', 'emr_case'];
export const WRITTEN_MODE_ORDER: StudyMode[] = ['w_reference', 'w_cover', 'w_blank', 'w_write', 'w_calc'];
export const ALL_MODES: StudyMode[] = [...MODE_ORDER, ...EMR_MODE_ORDER, ...WRITTEN_MODE_ORDER];

/** 저장된 값에 domain이 없으면(STEP 3 기록) 모드로 정한다 */
export function domainOf(x: { domain?: StudyDomain; mode: StudyMode }): StudyDomain {
  return x.domain ?? MODE_INFO[x.mode]?.domain ?? 'checklist';
}

export const MODE_GROUP_LABELS: Record<ModeGroup, string> = {
  order: '순서 학습',
  detail: '세부사항 학습',
  exam: '실전 테스트',
  emr: 'EMR',
  written: '수기 시험',
};

// ── 범위 ─────────────────────────────────────────────

export type RangeSpec =
  | { kind: 'all' }
  /** 원본 순서(order) 기준 구간. 번호 문자열은 정렬에 쓰지 않는다 */
  | { kind: 'interval'; fromId: string; toId: string }
  /** 실습 영역(skill-areas) 또는 원문 section */
  | { kind: 'section'; key: string }
  | { kind: 'manual'; itemIds: string[] }
  | { kind: 'starred' }
  | { kind: 'wrong' }
  | { kind: 'hand_hygiene' }
  | { kind: 'conditional' }
  /** 경구투약 알약/물약 같은 분기만 */
  | { kind: 'branch'; branchGroup: string };

// ── 세션 ─────────────────────────────────────────────

export type SessionStatus = 'in_progress' | 'submitted' | 'expired' | 'abandoned';

export type TimerKind = 'none' | 'source' | 'custom';

export interface TimerSetting {
  kind: TimerKind;
  /** source·custom일 때 분 */
  minutes: number | null;
  /** 시간이 끝났을 때: 자동 제출 또는 입력 잠금 */
  onExpire: 'auto_submit' | 'lock';
}

/** 한 번의 응답 기록. 첫 시도는 절대 지우지 않는다(정답 확인 뒤 다시 골라도 새 기록을 덧붙인다). */
export interface AttemptRecord {
  /** 문제 키(같은 행이 여러 문제에 나올 수 있어 itemId와 따로 둔다) */
  questionKey: string;
  itemId: string | null;
  /** 이 문제에서 몇 번째 시도인가(1부터) */
  attemptNo: number;
  answer: string;
  /** 즉시 판정한 경우만. 실전 모드·제출 뒤 채점은 null */
  correct: boolean | null;
  at: string;
}

export type SelfRating = 'remembered' | 'partial' | 'forgot';

export const SELF_RATING_LABELS: Record<SelfRating, string> = {
  remembered: '기억함',
  partial: '부분적으로 기억',
  forgot: '기억 못함',
};

/** 시나리오 조건(경구투약 알약/물약 등). 없는 키는 "모름" */
export type ScenarioConditions = Record<string, boolean>;

export interface StudySession<S = unknown> {
  id: string;
  /** 영역. STEP 3 이전 기록에는 없음(domainOf로 읽는다) */
  domain?: StudyDomain;
  /** 수기 세션은 WRITTEN_SCOPE_ID 또는 관련 실습 ID */
  skillId: string;
  mode: StudyMode;
  /** 종합 실전시험(STEP 6)의 한 단계이면 시험 ID */
  examId?: string | null;
  range: RangeSpec;
  /** 원본 order 순으로 정렬된 항목 ID */
  selectedItemIds: string[];
  difficulty: Difficulty;
  gradingMode: GradingMode;
  conditions: ScenarioConditions;
  timer: TimerSetting;
  /** 문제 생성·보기 섞기에 쓰는 시드(새로고침 뒤 같은 문제를 다시 만든다) */
  seed: number;
  currentIndex: number;
  /** 문제 키 → 현재 답 */
  userAnswers: Record<string, string>;
  attemptHistory: AttemptRecord[];
  selfRatings: Record<string, SelfRating>;
  /** 모드별 추가 상태(조립 순서, 보기 목록 등). JSON으로 저장 가능한 값만 */
  modeState: S;
  startedAt: string;
  deadlineAt: string | null;
  updatedAt: string;
  submittedAt: string | null;
  status: SessionStatus;
  dataVersion: string;
  gradingRuleVersion: string | null;
  /** 제출 뒤 결과 ID */
  resultId: string | null;
}

// ── 결과 ─────────────────────────────────────────────

/** 결과 행 상태. 채점 엔진 상태 + 누락 */
export type ResultStatus = GradingStatus | 'missing';

export const RESULT_STATUS_LABELS: Record<ResultStatus, string> = {
  correct: '정답',
  partial: '부분 정답',
  incorrect: '오답',
  unanswered: '미응답',
  uncertain: '검토 필요',
  not_applicable: '해당 없음',
  ungraded: '미채점',
  missing: '누락',
};

/**
 * 통합 오류 분류(STEP 7 오답노트). 결과를 만드는 쪽(체크리스트·EMR·수기 모드)이 행마다 채운다.
 * 검토 필요·미채점·안전 보류는 확정 오답과 섞지 않도록 따로 둔다.
 */
export type ErrorType =
  // 체크리스트
  | 'cl_missing_action'
  | 'cl_order'
  | 'cl_repeated_missing'
  | 'cl_duplicate'
  | 'cl_extra'
  | 'cl_detail_missing'
  | 'cl_numeric'
  | 'cl_unit'
  | 'cl_condition'
  | 'cl_contradiction'
  // EMR
  | 'emr_field_missing'
  | 'emr_value_wrong'
  | 'emr_drug_wrong'
  | 'emr_route_wrong'
  | 'emr_dose_wrong'
  | 'emr_site_wrong'
  | 'emr_time_wrong'
  | 'emr_conditional'
  | 'emr_unconfirmed'
  | 'emr_timing_confused'
  // 수기
  | 'w_concept_missing'
  | 'w_list_missing'
  | 'w_detail_wrong'
  | 'w_numeric'
  | 'w_comparison'
  | 'w_formula'
  | 'w_unit_conversion'
  | 'w_calc_result'
  | 'w_reason_missing'
  // 별도 관리(확정 오답 아님)
  | 'review_uncertain'
  | 'rule_missing'
  | 'clinical_hold';

export const ERROR_TYPE_LABELS: Record<ErrorType, string> = {
  cl_missing_action: '수행 행동 누락',
  cl_order: '수행 순서 오류',
  cl_repeated_missing: '반복 행동 누락',
  cl_duplicate: '수행 행동 중복',
  cl_extra: '불필요한 행동',
  cl_detail_missing: '세부사항 누락',
  cl_numeric: '수치 오류',
  cl_unit: '단위 오류',
  cl_condition: '조건 오류',
  cl_contradiction: '반대 행동',
  emr_field_missing: '기록 요소 누락',
  emr_value_wrong: '실제 기록값 오류',
  emr_drug_wrong: '약물·혈액제제 정보 오류',
  emr_route_wrong: '투여 경로 오류',
  emr_dose_wrong: '용량 오류',
  emr_site_wrong: '주사 부위 오류',
  emr_time_wrong: '시간 오류',
  emr_conditional: '조건부 기록 오류',
  emr_unconfirmed: '확인되지 않은 기록',
  emr_timing_confused: '관찰 시점 혼동',
  w_concept_missing: '핵심 개념 누락',
  w_list_missing: '나열 항목 누락',
  w_detail_wrong: '세부사항 오류',
  w_numeric: '수치·단위 오류',
  w_comparison: '비교 대상 오류',
  w_formula: '계산 공식 오류',
  w_unit_conversion: '단위 변환 오류',
  w_calc_result: '계산 결과 오류',
  w_reason_missing: '이유 설명 누락',
  review_uncertain: '자동 판단 불확실',
  rule_missing: '채점 규칙 미작성',
  clinical_hold: '임상 안전 검토 보류',
};

export interface ResultRow {
  /** 결과 안에서 고유한 키 */
  key: string;
  /**
   * 원본 항목 ID. 체크리스트 `oral:3-1` · EMR 기록 요소 `emr:<skillId>:<fieldId>` · 수기 주제 `w:<topicId>`
   * (같은 문구라도 수행 시점이 다른 체크리스트 행은 ID가 다르다)
   */
  itemId: string;
  /** 문제 ID(수기 변형 문제·EMR 사례 등). 없으면 itemId와 같은 문제 */
  questionId?: string;
  /** 출처 표시(예: 자료집 p.74) */
  sourceRef?: string;
  number: string;
  order: number;
  originalText: string;
  userAnswer: string;
  /** 사용자 답안에서의 위치(1부터). 없으면 null */
  userPosition: number | null;
  status: ResultStatus;
  /** 순서 오류(행동은 맞지만 위치가 틀림) */
  orderError: boolean;
  matchedConcepts: string[];
  missingConcepts: string[];
  incorrectConcepts: string[];
  numericErrors: string[];
  contradictions: string[];
  reviewReason: string | null;
  feedback: string[];
  /** auto: 채점 엔진 · choice: 보기 선택 판정 · self: 자기평가 · peer: 실제 술기 동료·자가 평가(웹이 관찰한 것 아님) */
  judgedBy: 'auto' | 'choice' | 'self' | 'peer';
  /** 첫 시도가 맞았는가(즉시 판정 모드). 그 외 null */
  firstAttemptCorrect: boolean | null;
  ruleStatus: string | null;
  /** 오류 분류(STEP 7). 없으면 오답노트가 상태·개념 목록에서 추정한다 */
  errorTypes?: ErrorType[];
}

export interface ResultSummary {
  /** 평가한 행(해당 없음·미채점 제외) */
  evaluated: number;
  correct: number;
  partial: number;
  incorrect: number;
  missing: number;
  orderErrors: number;
  review: number;
  ungraded: number;
  notApplicable: number;
  /** 행동 정확도(정답 + 부분×0.5) / 평가 행. 평가 행이 없으면 null */
  actionAccuracy: number | null;
  /** 순서 정확도. 순서를 보지 않는 모드는 null */
  orderAccuracy: number | null;
  /** 첫 시도 정답률(즉시 판정 모드) */
  firstAttemptAccuracy: number | null;
  /** 중복으로 쓴 문장·추가 문장(전체 순서 채점) */
  duplicates: number | null;
  extras: number | null;
  /** 연습 점수(확정 판정 행만) */
  practiceScore: number | null;
  maxPracticeScore: number | null;
}

export interface StudyResult {
  id: string;
  sessionId: string;
  /** 영역. STEP 3 이전 기록에는 없음(domainOf로 읽는다) */
  domain?: StudyDomain;
  skillId: string;
  mode: StudyMode;
  /** 종합 실전시험의 한 단계 결과이면 시험 ID */
  examId?: string | null;
  /** EMR 사례 ID 등 */
  scenarioId?: string | null;
  difficulty: Difficulty;
  gradingMode: GradingMode | null;
  selectedItemIds: string[];
  conditions: ScenarioConditions;
  startedAt: string;
  finishedAt: string;
  durationSec: number;
  /** 시간 제한으로 끝났는가 */
  timedOut: boolean;
  /** 일부만 풀고 제출했는가 */
  partialSubmission: boolean;
  rows: ResultRow[];
  summary: ResultSummary;
  /** 자기평가(B)는 자동 채점과 따로 */
  selfRatings: Record<string, SelfRating>;
  /** 순서 채점 시 분절별 역할(추가·중복 문장 보기용) */
  extraStatements: Array<{ text: string; role: 'duplicate' | 'extra' }>;
  scoreDisclaimer: string;
  dataVersion: string;
  gradingRuleVersion: string | null;
}
