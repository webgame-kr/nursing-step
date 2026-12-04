import type { GradingMode } from '../../schemas/grading-rule.schema';
import type { Difficulty, ErrorType, ResultStatus, SelfRating, StudyDomain, StudyMode } from '../learning/types';

/**
 * STEP 7 통합 오답노트·숙련도 타입. 웹 학습용 지표이며 학교 공식 평가가 아니다.
 * 저장 형식은 docs/STORAGE_SCHEMA.md, 계산식은 docs/MASTERY_RULES.md.
 */

/**
 * 판정 근거의 종류. 같은 "정답"이라도 암기 증거의 강도가 다르다.
 * - free_text: 힌트 없는 자유서술(H 전체 쓰기, G 실전, EMR 무힌트·사례, 수기 자유서술·계산)
 * - cued_text: 단서가 있는 쓰기(빈칸, 누락 찾기, G 단계별)
 * - choice: 보기 선택·카드 조립
 * - self: 스스로 평가(가리기 암기, 검토 필요 답안의 사용자 판정)
 * - peer: 실제 술기 자가·동료 평가(웹이 관찰한 것 아님)
 */
export type EvidenceKind = 'free_text' | 'cued_text' | 'choice' | 'self' | 'peer';

export const EVIDENCE_LABELS: Record<EvidenceKind, string> = {
  free_text: '무힌트 자유서술',
  cued_text: '단서 있는 쓰기',
  choice: '보기·카드 선택',
  self: '자기평가',
  peer: '실제 술기 평가',
};

/**
 * 한 시도의 판정. pending은 검토 필요·미채점·안전 보류(정답도 오답도 아님), none은 판정 없음(넘긴 문제·해당 없음).
 */
export type AttemptOutcome = 'correct' | 'partial' | 'wrong' | 'pending' | 'none';

/** 학습 시도 기록 하나(결과의 한 행). 답안 원문은 결과(StudyResult)에 있고 여기서는 resultId·rowKey로 가리킨다. */
export interface AttemptEntry {
  /** `${resultId}#${rowKey}` (같은 결과를 두 번 저장해도 한 번만 기록) */
  id: string;
  resultId: string;
  rowKey: string;
  sessionId: string;
  examId: string | null;
  skillId: string | null;
  domain: StudyDomain;
  mode: StudyMode;
  difficulty: Difficulty;
  gradingMode: GradingMode | null;
  sourceItemId: string;
  questionId: string | null;
  /** 결과 행의 자동 판정 상태(자기평가 행은 ungraded) */
  autoStatus: ResultStatus;
  orderError: boolean;
  /** 자기평가 값(가리기 암기) */
  selfRating: SelfRating | null;
  /** 즉시 판정 모드에서 첫 시도가 맞았는가 */
  firstAttemptCorrect: boolean | null;
  evidence: EvidenceKind;
  outcome: AttemptOutcome;
  errorTypes: ErrorType[];
  /** 빠뜨린 개념(수기·EMR 개념 단위 취약 추적용) */
  missedConcepts: string[];
  /** 결과 저장 시각(ms) */
  at: number;
  dataVersion: string;
  gradingRuleVersion: string | null;
}

/** 검토 필요 답안에 대한 사용자 판정. 자동 판정은 그대로 두고 따로 저장한다 */
export interface ManualJudgment {
  attemptId: string;
  verdict: 'correct' | 'partial' | 'wrong';
  at: number;
  note?: string;
}

export type MasteryClass = 'unlearned' | 'learning' | 'weak' | 'due' | 'stable' | 'mastered';

export const MASTERY_LABELS: Record<MasteryClass, string> = {
  unlearned: '미학습',
  learning: '학습 중',
  weak: '취약',
  due: '복습 필요',
  stable: '안정',
  mastered: '숙달',
};

export interface MasterySettings {
  /** 근거 종류별 가중치(0이면 숙련도에 반영 안 함) */
  weights: Record<EvidenceKind, number>;
  /** 한 번의 판정이 점수를 목표값 쪽으로 끌어당기는 비율(0~1) */
  learningRate: number;
  /** 복습 간격(일). 0번째 = 오답 직후(당일) */
  intervalsDays: number[];
  /** 무힌트 자유서술이 아닌 정답으로 올라갈 수 있는 최대 간격 단계 */
  nonFreeTextMaxStep: number;
  /** 숙달: 무힌트 자유서술 연속 정답 횟수 */
  masteredFreeTextStreak: number;
  /** 숙달 최소 점수 */
  masteredScore: number;
  /** 안정 최소 점수·연속 정답 */
  stableScore: number;
  stableStreak: number;
  /** 취약: 이 점수 미만 */
  weakScore: number;
}

export const DEFAULT_MASTERY_SETTINGS: MasterySettings = {
  weights: { free_text: 1, cued_text: 0.7, choice: 0.5, self: 0.3, peer: 0 },
  learningRate: 0.5,
  intervalsDays: [0, 1, 3, 7, 14],
  nonFreeTextMaxStep: 2,
  masteredFreeTextStreak: 3,
  masteredScore: 85,
  stableScore: 70,
  stableStreak: 2,
  weakScore: 40,
};

/** 오답노트 항목(원본 항목 하나). 반복 행동(손위생 등)은 원본 ID가 달라 각각 따로 남는다 */
export interface ReviewItem {
  /** = sourceItemId */
  id: string;
  skillId: string | null;
  domain: StudyDomain;
  sourceItemId: string;
  /** 지금까지 본 오류 유형 */
  errorTypes: ErrorType[];
  errorTypeCounts: Partial<Record<ErrorType, number>>;
  /** 빠뜨린 개념별 횟수(변형 문제가 달라도 같은 원본 개념이면 합산) */
  conceptMisses: Record<string, number>;
  firstIncorrectAt: number | null;
  lastIncorrectAt: number | null;
  lastAttemptAt: number | null;
  lastCorrectAt: number | null;
  incorrectCount: number;
  partialCount: number;
  correctCount: number;
  /** 검토 필요·미채점·보류(판정 보류) */
  pendingCount: number;
  consecutiveCorrectCount: number;
  /** 무힌트 자유서술 연속 정답 */
  freeTextStreak: number;
  /** 실제 술기 평가(웹 자동 채점과 따로 셈) */
  peer: { correct: number; partial: number; wrong: number };
  /** 0~100. 판정 근거가 없으면 null */
  masteryScore: number | null;
  intervalStep: number;
  nextReviewAt: number | null;
  /** 마지막 판정 */
  lastOutcome: AttemptOutcome | null;
  attemptIds: string[];
  /** 가장 최근 오답 시도(답안 보기용) */
  lastWrongAttemptId: string | null;
}

export interface RetestPlan {
  key: string;
  domain: StudyDomain;
  skillId: string;
  mode: StudyMode;
  difficulty: Difficulty;
  itemIds: string[];
  title: string;
  reason: string;
}
