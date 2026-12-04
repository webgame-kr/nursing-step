import type { StudyMode } from '../learning/types';
import type { ChecklistMethod, ExamConfig, ExamPartKind, ExamSession, ExamStep, ExamTimer } from './types';

/**
 * 종합 실전시험 상태 관리(순수 함수). 화면 이동과 상관없이 시험 상태와 단계 전환을 여기서만 바꾼다.
 * - 단계 순서: 실습마다 체크리스트 → EMR, 마지막에 수기(관련 주제를 모아 한 번).
 * - 실전 기본: 확정한 단계는 다시 고칠 수 없다(allowRevisit=false). 연습에서만 돌아가 고칠 수 있다.
 * - 시간: 마감 시각(절대 시각)으로 계산. 새로고침·화면 잠금 뒤에도 맞다.
 */

export const CHECKLIST_METHOD_MODE: Record<ChecklistMethod, StudyMode> = {
  next_choice: 'next_choice',
  assemble: 'assemble',
  step_write: 'step_write',
  full_write: 'full_write',
};

export const CHECKLIST_METHOD_LABELS: Record<ChecklistMethod, string> = {
  next_choice: '다음 행동 선택',
  assemble: '전체 순서 조립',
  step_write: '단계별 자유서술',
  full_write: '무힌트 전체 자유서술',
};

export interface StepSpec {
  key: string;
  kind: ExamPartKind;
  skillId: string | null;
  mode: StudyMode;
}

/** 시험 유형·난이도의 기본 설정(설정 화면에서 바꿀 수 있음) */
export function defaultsForLevel(level: ExamConfig['level']): Pick<ExamConfig, 'checklistMethod' | 'emrMethod' | 'writtenScope' | 'allowRevisit'> {
  switch (level) {
    case 'basic':
      return {
        checklistMethod: 'next_choice',
        emrMethod: 'recall',
        writtenScope: 'related',
        allowRevisit: true,
      };
    case 'advanced':
      return {
        checklistMethod: 'assemble',
        emrMethod: 'recall',
        writtenScope: 'related_common',
        allowRevisit: false,
      };
    case 'exam':
      return {
        checklistMethod: 'full_write',
        emrMethod: 'case',
        writtenScope: 'related',
        allowRevisit: false,
      };
  }
}

export function partsForType(type: ExamConfig['examType']): ExamPartKind[] {
  switch (type) {
    case 'checklist_emr':
      return ['checklist', 'emr'];
    case 'emr_written':
      return ['emr', 'written'];
    default:
      return ['checklist', 'emr', 'written'];
  }
}

/** 단계 계획. 같은 설정이면 언제나 같은 순서 */
export function planExamSteps(config: Pick<ExamConfig, 'skillIds' | 'parts' | 'checklistMethod' | 'emrMethod'>): StepSpec[] {
  const out: StepSpec[] = [];
  for (const skillId of config.skillIds) {
    if (config.parts.includes('checklist'))
      out.push({
        key: `${skillId}:checklist`,
        kind: 'checklist',
        skillId,
        mode: CHECKLIST_METHOD_MODE[config.checklistMethod],
      });
    if (config.parts.includes('emr'))
      out.push({
        key: `${skillId}:emr`,
        kind: 'emr',
        skillId,
        mode: config.emrMethod === 'case' ? 'emr_case' : 'emr_recall',
      });
  }
  if (config.parts.includes('written'))
    out.push({
      key: 'written',
      kind: 'written',
      skillId: null,
      mode: 'w_write',
    });
  return out;
}

export interface MadeStep {
  sessionId: string;
  gradingRuleVersion: string | null;
  scenarioId: string | null;
  notices: string[];
  /** 단계 세션이 실제로 쓰는 모드(예: 검토된 사례가 없어 사례형을 못 쓰면 시작 전에 안내만 하고 그대로 둔다) */
  mode: StudyMode;
}

export function createExam(
  config: ExamConfig,
  makeStep: (spec: StepSpec) => MadeStep,
  opts: {
    examId: string;
    now: Date;
    dataVersion: string;
    scopeNotices?: string[];
  },
): ExamSession {
  const nowIso = opts.now.toISOString();
  const versions: Record<string, string | null> = {};
  const steps: ExamStep[] = planExamSteps(config).map((spec) => {
    const made = makeStep(spec);
    versions[made.sessionId] = made.gradingRuleVersion;
    return {
      key: spec.key,
      kind: spec.kind,
      skillId: spec.skillId,
      mode: made.mode,
      difficulty: 'exam',
      sessionId: made.sessionId,
      status: 'pending',
      activatedAt: null,
      confirmedAt: null,
      deadlineAt: null,
      timedOut: false,
      scenarioId: made.scenarioId,
      notices: made.notices,
    };
  });
  const totalMin = config.timer.kind === 'total' && config.timer.totalMinutes && config.timer.totalMinutes > 0 ? config.timer.totalMinutes : null;
  const exam: ExamSession = {
    examId: opts.examId,
    config,
    steps,
    currentStep: 0,
    status: 'in_progress',
    startedAt: nowIso,
    deadlineAt: totalMin === null ? null : new Date(opts.now.getTime() + totalMin * 60_000).toISOString(),
    updatedAt: nowIso,
    submittedAt: null,
    gradedAt: null,
    timedOut: false,
    locked: false,
    resultIds: [],
    dataVersion: opts.dataVersion,
    gradingRuleVersions: versions,
    scopeNotices: opts.scopeNotices ?? [],
  };
  return steps.length > 0 ? activateStep(exam, 0, opts.now) : exam;
}

function partMinutes(timer: ExamTimer, kind: ExamPartKind): number | null {
  if (timer.kind !== 'per_part') return null;
  const m = timer.partMinutes[kind];
  return m !== undefined && m > 0 ? m : null;
}

function withStep(exam: ExamSession, idx: number, patch: Partial<ExamStep>, now: Date): ExamSession {
  return {
    ...exam,
    steps: exam.steps.map((s, i) => (i === idx ? { ...s, ...patch } : s)),
    updatedAt: now.toISOString(),
  };
}

/** 단계 시작. 단계 마감은 처음 시작할 때 한 번만 정한다(돌아와도 다시 늘어나지 않음) */
export function activateStep(exam: ExamSession, idx: number, now: Date): ExamSession {
  const step = exam.steps[idx];
  if (!step)
    return {
      ...exam,
      currentStep: exam.steps.length,
      updatedAt: now.toISOString(),
    };
  if (step.status !== 'pending') return { ...exam, currentStep: idx, updatedAt: now.toISOString() };
  const min = partMinutes(exam.config.timer, step.kind);
  return {
    ...withStep(
      exam,
      idx,
      {
        status: 'active',
        activatedAt: now.toISOString(),
        deadlineAt: min === null ? null : new Date(now.getTime() + min * 60_000).toISOString(),
      },
      now,
    ),
    currentStep: idx,
  };
}

/** 지금 단계를 확정하고 다음 미완료 단계로 간다. 다 끝나면 검토 화면(currentStep = 단계 수) */
export function confirmCurrentStep(exam: ExamSession, now: Date, timedOut = false): ExamSession {
  if (exam.status !== 'in_progress') return exam;
  const idx = exam.currentStep;
  const step = exam.steps[idx];
  if (!step) return exam;
  let next = step.status === 'confirmed' ? exam : withStep(exam, idx, { status: 'confirmed', confirmedAt: now.toISOString(), timedOut }, now);
  const pending = next.steps.findIndex((s) => s.status !== 'confirmed');
  if (pending === -1)
    return {
      ...next,
      currentStep: next.steps.length,
      updatedAt: now.toISOString(),
    };
  next = activateStep(next, pending, now);
  return next;
}

/** 다른 단계로 이동. 확정한 단계는 수정 허용일 때만 다시 연다. 아직 시작 안 한 단계로 건너뛰지 않는다 */
export function goToStep(exam: ExamSession, idx: number, now: Date): ExamSession {
  if (exam.status !== 'in_progress') return exam;
  const step = exam.steps[idx];
  if (!step) return idx === exam.steps.length && exam.steps.every((s) => s.status === 'confirmed') ? { ...exam, currentStep: idx } : exam;
  if (step.status === 'pending') return exam;
  if (step.status === 'confirmed' && !exam.config.allowRevisit) return exam;
  return { ...exam, currentStep: idx, updatedAt: now.toISOString() };
}

export function isPastDeadline(deadlineAt: string | null, now: Date): boolean {
  return deadlineAt !== null && new Date(deadlineAt).getTime() <= now.getTime();
}

/** 이 단계 답을 지금 고칠 수 있는가 */
export function canEditStep(exam: ExamSession, idx: number, now: Date): boolean {
  if (exam.status !== 'in_progress' || exam.locked) return false;
  const step = exam.steps[idx];
  if (!step) return false;
  if (isPastDeadline(exam.deadlineAt, now)) return false;
  if (isPastDeadline(step.deadlineAt, now)) return false;
  if (step.status === 'active') return true;
  return step.status === 'confirmed' && exam.config.allowRevisit && !step.timedOut;
}

/** 남은 시간(ms): 전체 마감과 현재 단계 마감 중 이른 것. 제한 없으면 null */
export function examRemainingMs(exam: ExamSession, now: Date): number | null {
  const step = exam.steps[exam.currentStep];
  const deadlines = [exam.deadlineAt, step?.status === 'active' ? step.deadlineAt : null].filter((d): d is string => d !== null);
  if (deadlines.length === 0) return null;
  return Math.max(0, Math.min(...deadlines.map((d) => new Date(d).getTime())) - now.getTime());
}

export type ExpiryAction =
  | { kind: 'none' }
  /** 단계 시간 종료: auto_submit이면 이 단계를 확정하고 다음으로 */
  | { kind: 'part_auto_confirm'; stepIndex: number }
  /** 단계 시간 종료(lock): 입력만 잠김. 사용자가 확정 */
  | { kind: 'part_locked'; stepIndex: number }
  /** 전체 시간 종료: auto_submit이면 최종 제출 */
  | { kind: 'total_auto_submit' }
  /** 전체 시간 종료(lock): 입력 잠금, 사용자가 제출 */
  | { kind: 'total_locked' };

/** 시간 확인(0.5초마다·화면이 다시 보일 때·불러올 때). 반환값대로 컨트롤러가 처리한다 */
export function checkExpiry(exam: ExamSession, now: Date): ExpiryAction {
  if (exam.status !== 'in_progress') return { kind: 'none' };
  if (isPastDeadline(exam.deadlineAt, now)) {
    if (exam.config.timer.onExpire === 'auto_submit') return { kind: 'total_auto_submit' };
    return exam.locked ? { kind: 'none' } : { kind: 'total_locked' };
  }
  const idx = exam.steps.findIndex((s) => s.status === 'active' && isPastDeadline(s.deadlineAt, now));
  if (idx >= 0) return exam.config.timer.onExpire === 'auto_submit' ? { kind: 'part_auto_confirm', stepIndex: idx } : { kind: 'part_locked', stepIndex: idx };
  return { kind: 'none' };
}

/** 시간 종료 처리(auto_submit 단계 확정·lock 표시). 최종 제출은 컨트롤러가 한다 */
export function applyExpiry(exam: ExamSession, action: ExpiryAction, now: Date): ExamSession {
  switch (action.kind) {
    case 'part_auto_confirm': {
      const at = exam.currentStep === action.stepIndex ? exam : { ...exam, currentStep: action.stepIndex };
      return confirmCurrentStep(at, now, true);
    }
    case 'total_locked':
      return { ...exam, locked: true, updatedAt: now.toISOString() };
    default:
      return exam;
  }
}

/** 최종 제출 표시(채점·결과 저장은 컨트롤러). 이미 제출했으면 그대로(중복 제출 방지) */
export function markSubmitted(exam: ExamSession, now: Date, timedOut: boolean): ExamSession {
  if (exam.status !== 'in_progress') return exam;
  return {
    ...exam,
    status: 'submitted',
    submittedAt: now.toISOString(),
    timedOut,
    steps: exam.steps.map((s) =>
      s.status === 'confirmed'
        ? s
        : {
            ...s,
            status: 'confirmed',
            confirmedAt: now.toISOString(),
            timedOut: s.timedOut || timedOut,
          },
    ),
    currentStep: exam.steps.length,
    updatedAt: now.toISOString(),
  };
}

export function markGraded(exam: ExamSession, resultIds: string[], now: Date): ExamSession {
  return {
    ...exam,
    status: 'graded',
    gradedAt: now.toISOString(),
    resultIds,
    updatedAt: now.toISOString(),
  };
}

/** 단계 결과 ID(같은 시험을 두 번 채점해도 결과가 두 번 저장되지 않게 고정) */
export function examResultId(examId: string, stepKey: string): string {
  return `res_${examId}_${stepKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}
