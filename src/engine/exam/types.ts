import type { GradingMode } from '../../schemas/grading-rule.schema';
import type { Difficulty, StudyMode } from '../learning/types';

/**
 * 종합 실전시험(STEP 6) 타입. 저장 형식은 docs/EXAM_SESSION_SCHEMA.md.
 * 시험은 단계(체크리스트 → EMR → 수기)를 잇는 컨트롤러이고, 각 단계의 답은 일반 학습 세션(StudySession, examId 있음)에 저장한다.
 * 그래서 새로고침해도 문제·보기·답이 그대로 복원된다(세션마다 시드와 확정 문제 목록을 저장).
 */

export type ExamPhase = 'setup' | 'checklist' | 'emr' | 'written' | 'review' | 'submitted' | 'graded' | 'abandoned';

export type ExamPartKind = 'checklist' | 'emr' | 'written';

export const EXAM_PART_LABELS: Record<ExamPartKind, string> = {
  checklist: '체크리스트 수행',
  emr: 'EMR 작성',
  written: '수기 시험',
};

/** A 전체 · B 체크리스트+EMR · C EMR+수기 · D 사용자 지정 · E 무작위 실습 · F 복수 실습 */
export type ExamType = 'full' | 'checklist_emr' | 'emr_written' | 'custom' | 'random' | 'multi';

export const EXAM_TYPE_LABELS: Record<ExamType, string> = {
  full: '전체 종합 실전시험',
  checklist_emr: '체크리스트 + EMR',
  emr_written: 'EMR + 수기',
  custom: '사용자 지정 시험',
  random: '무작위 실습 시험',
  multi: '복수 실습 모의시험',
};

/** basic 기본 · advanced 심화 · exam 실전 */
export type ExamLevel = 'basic' | 'advanced' | 'exam';

export const EXAM_LEVEL_LABELS: Record<ExamLevel, string> = {
  basic: '기본',
  advanced: '심화',
  exam: '실전',
};

export type ChecklistMethod = 'next_choice' | 'assemble' | 'step_write' | 'full_write';
export type EmrMethod = 'recall' | 'case';
/** related 선택 실습 관련 주제 · related_common 관련 + 투약 공통 · all 전체(국소투약 포함) */
export type WrittenScope = 'related' | 'related_common' | 'all';

export type ExamTimerKind = 'none' | 'total' | 'per_part';

export interface ExamTimer {
  kind: ExamTimerKind;
  /** total: 전체 분 */
  totalMinutes: number | null;
  /** per_part: 단계별 분(없으면 그 단계는 제한 없음) */
  partMinutes: Partial<Record<ExamPartKind, number>>;
  /**
   * 시간이 끝났을 때.
   * auto_submit: 단계 시간 종료 → 그 단계를 확정하고 다음 단계로. 전체 시간 종료 → 지금까지의 답으로 최종 제출.
   * lock: 입력을 잠그고(답 보존) 사용자가 확정·제출한다.
   */
  onExpire: 'auto_submit' | 'lock';
}

export interface ExamConfig {
  examType: ExamType;
  /** 시험 볼 실습(무작위 시험은 시작할 때 하나로 정해 저장) */
  skillIds: string[];
  level: ExamLevel;
  parts: ExamPartKind[];
  checklistMethod: ChecklistMethod;
  emrMethod: EmrMethod;
  writtenScope: WrittenScope;
  /** 수기 문항 수(가용 문항보다 많으면 가용 수만큼, 중복 생성 안 함) */
  writtenCount: number;
  gradingMode: GradingMode;
  timer: ExamTimer;
  /** 확정한 이전 단계로 돌아가 고칠 수 있는가(연습). 실전 기본은 false */
  allowRevisit: boolean;
}

/** 단계 하나(실습 하나의 체크리스트·EMR, 또는 수기) */
export interface ExamStep {
  key: string;
  kind: ExamPartKind;
  /** 수기 단계는 null(여러 실습 관련 주제) */
  skillId: string | null;
  mode: StudyMode;
  difficulty: Difficulty;
  /** 이 단계 답을 저장하는 학습 세션 */
  sessionId: string;
  status: 'pending' | 'active' | 'confirmed';
  activatedAt: string | null;
  confirmedAt: string | null;
  /** 단계 시간 제한 마감(단계별 타이머일 때, 시작할 때 정함) */
  deadlineAt: string | null;
  /** 단계 시간 종료로 확정됐는가 */
  timedOut: boolean;
  scenarioId: string | null;
  /** 시작 전 안내(사례 없음 등) */
  notices: string[];
}

export type ExamStatus = 'in_progress' | 'submitted' | 'graded' | 'abandoned';

export interface ExamSession {
  examId: string;
  config: ExamConfig;
  steps: ExamStep[];
  currentStep: number;
  status: ExamStatus;
  startedAt: string;
  /** 전체 시간 마감(전체 타이머일 때) */
  deadlineAt: string | null;
  updatedAt: string;
  submittedAt: string | null;
  gradedAt: string | null;
  /** 시간 종료로 최종 제출됐는가 */
  timedOut: boolean;
  /** 전체 시간이 끝나 입력이 잠겼는가(lock 정책) */
  locked: boolean;
  /** 단계별 결과 ID(최종 제출 뒤에만) */
  resultIds: string[];
  dataVersion: string;
  /** 단계 세션별 채점 규칙 버전(sessionId → 버전) */
  gradingRuleVersions: Record<string, string | null>;
  /** 시험 시작 전 평가 범위 안내 */
  scopeNotices: string[];
}

/** 현재 단계(화면) */
export function examPhaseOf(exam: Pick<ExamSession, 'status' | 'steps' | 'currentStep'>): ExamPhase {
  if (exam.status === 'abandoned') return 'abandoned';
  if (exam.status === 'graded') return 'graded';
  if (exam.status === 'submitted') return 'submitted';
  const step = exam.steps[exam.currentStep];
  if (!step) return 'review';
  if (exam.steps.every((s) => s.status === 'confirmed')) return 'review';
  return step.kind;
}
