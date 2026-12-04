import type { GradingMode } from '../../schemas/grading-rule.schema';
import { getDatabaseMetadata, getSkillById } from '../../repositories/database-repository';
import { DEFAULT_GRADING_MODE, getChecklistRuleSetVersion } from '../grading';
import { newId, newSeed } from './random';
import { MODE_INFO, type Difficulty, type RangeSpec, type ScenarioConditions, type StudyMode, type StudySession, type TimerSetting } from './types';

/**
 * 공통 학습 세션. 모든 모드가 같은 구조를 쓴다(모드별 상태는 modeState).
 * 시간은 시작 시각과 마감 시각(절대 시각)으로 저장한다. 남은 시간은 매번 현재 시각으로 다시 계산하므로
 * 새로고침·탭 전환·화면 잠금 뒤에도 맞다.
 */

export interface CreateSessionInput<S> {
  skillId: string;
  mode: StudyMode;
  range: RangeSpec;
  selectedItemIds: string[];
  difficulty: Difficulty;
  gradingMode?: GradingMode;
  conditions?: ScenarioConditions;
  timer?: TimerSetting;
  modeState: S;
  seed?: number;
  now?: Date;
  id?: string;
  examId?: string | null;
  /** 채점 규칙 버전(체크리스트가 아닌 영역은 직접 넘긴다) */
  gradingRuleVersion?: string | null;
}

export const NO_TIMER: TimerSetting = { kind: 'none', minutes: null, onExpire: 'auto_submit' };

export function dataVersion(): string {
  return getDatabaseMetadata()?.schemaVersion ?? 'unknown';
}

/** 실습 자료의 시간 제한(분). 자료에 없으면 null(피하주사 sc 등) */
export function sourceTimeLimit(skillId: string): number | null {
  return getSkillById(skillId)?.durationMinutes ?? null;
}

/** 타이머 설정의 실제 분. 자료 시간이 없는데 source를 고르면 null */
export function timerMinutes(skillId: string, timer: TimerSetting): number | null {
  if (timer.kind === 'none') return null;
  if (timer.kind === 'source') return sourceTimeLimit(skillId);
  return timer.minutes !== null && timer.minutes > 0 ? timer.minutes : null;
}

export function createSession<S>(input: CreateSessionInput<S>): StudySession<S> {
  const now = input.now ?? new Date();
  const timer = input.timer ?? NO_TIMER;
  const minutes = timerMinutes(input.skillId, timer);
  return {
    id: input.id ?? newId('ses'),
    domain: MODE_INFO[input.mode].domain,
    skillId: input.skillId,
    mode: input.mode,
    examId: input.examId ?? null,
    range: input.range,
    selectedItemIds: [...input.selectedItemIds],
    difficulty: input.difficulty,
    gradingMode: input.gradingMode ?? DEFAULT_GRADING_MODE,
    conditions: { ...(input.conditions ?? {}) },
    timer: { ...timer, minutes },
    seed: input.seed ?? newSeed(),
    currentIndex: 0,
    userAnswers: {},
    attemptHistory: [],
    selfRatings: {},
    modeState: input.modeState,
    startedAt: now.toISOString(),
    deadlineAt: minutes === null ? null : new Date(now.getTime() + minutes * 60_000).toISOString(),
    updatedAt: now.toISOString(),
    submittedAt: null,
    status: 'in_progress',
    dataVersion: dataVersion(),
    gradingRuleVersion: input.gradingRuleVersion !== undefined ? input.gradingRuleVersion : MODE_INFO[input.mode].domain === 'checklist' ? getChecklistRuleSetVersion(input.skillId) : null,
    resultId: null,
  };
}

/** 남은 시간(ms). 제한 없으면 null, 지났으면 0 */
export function remainingMs(session: Pick<StudySession, 'deadlineAt'>, now: Date = new Date()): number | null {
  if (!session.deadlineAt) return null;
  return Math.max(0, new Date(session.deadlineAt).getTime() - now.getTime());
}

export function isExpired(session: Pick<StudySession, 'deadlineAt'>, now: Date = new Date()): boolean {
  const r = remainingMs(session, now);
  return r !== null && r <= 0;
}

export function elapsedSec(session: Pick<StudySession, 'startedAt'>, now: Date = new Date()): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(session.startedAt).getTime()) / 1000));
}

export function formatDuration(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

/** 시도 기록 추가. 이전 기록은 지우지 않는다 */
export function recordAttempt<S>(
  session: StudySession<S>,
  questionKey: string,
  itemId: string | null,
  answer: string,
  correct: boolean | null,
  now: Date = new Date(),
): StudySession<S> {
  const attemptNo = session.attemptHistory.filter((a) => a.questionKey === questionKey).length + 1;
  return {
    ...session,
    attemptHistory: [...session.attemptHistory, { questionKey, itemId, attemptNo, answer, correct, at: now.toISOString() }],
    userAnswers: { ...session.userAnswers, [questionKey]: answer },
    updatedAt: now.toISOString(),
  };
}

export function firstAttempt(session: StudySession, questionKey: string) {
  return session.attemptHistory.find((a) => a.questionKey === questionKey && a.attemptNo === 1);
}

export function lastAttempt(session: StudySession, questionKey: string) {
  const xs = session.attemptHistory.filter((a) => a.questionKey === questionKey);
  return xs[xs.length - 1];
}
