import { navigate } from '../../app/useHashRoute';
import { createExam, examResultId, markGraded, markSubmitted, separateEmrRole, type ExamConfig, type ExamSession, type StepSpec } from '../../engine/exam';
import { buildStudyResult, createRng, dataVersion, newId, type StudyResult, type StudySession } from '../../engine/learning';
import { getChecklist, getChecklistItem } from '../../repositories/database-repository';
import { getExam, saveExam } from '../../storage/exams';
import { getSession, saveSession } from '../../storage/sessions';
import { getResult, saveResult } from '../../storage/study-results';
import type { ChecklistItem } from '../../types';
import { MODE_DEFINITIONS } from '../modes/registry';
import { buildStudySession } from '../setup/start';
import { emrStepSource, examSkillCandidates, writtenStepSource } from './phase-sources';

/**
 * 종합 실전시험 컨트롤러(화면 밖 로직). 단계 세션 만들기·최종 제출·채점·결과 저장.
 * 단계 답은 학습 세션(examId 있음)에 저장하고, 결과는 최종 제출 때 한 번만 만든다(단계 중 채점 결과를 보이지 않음).
 */

const NO_TIMER = {
  kind: 'none',
  minutes: null,
  onExpire: 'auto_submit',
} as const;

/** 무작위 실습 시험: 시작할 때 시험 가능 실습 중 하나를 고른다 */
export function resolveSkills(config: ExamConfig, seed: number): string[] {
  if (config.examType !== 'random') return config.skillIds;
  const pool = config.skillIds.length > 0 ? config.skillIds : examSkillCandidates();
  const rng = createRng(seed);
  return [pool[Math.floor(rng() * pool.length)]!];
}

function makeStepSession(spec: StepSpec, config: ExamConfig, examId: string, now: Date, seed: number) {
  if (spec.kind === 'checklist') {
    const ids = getChecklist(spec.skillId!).map((i) => i.id);
    const s = buildStudySession({
      skillId: spec.skillId!,
      mode: spec.mode,
      range: { kind: 'all' },
      itemIds: ids,
      difficulty: 'exam',
      gradingMode: config.gradingMode,
      conditions: {},
      timer: NO_TIMER,
      examId,
      now,
    });
    return {
      session: s,
      scenarioId: null as string | null,
      notices: [] as string[],
      mode: spec.mode,
    };
  }
  if (spec.kind === 'emr') {
    const src = emrStepSource(spec.skillId!, config.emrMethod);
    const s = buildStudySession({
      skillId: spec.skillId!,
      mode: src.mode,
      range: { kind: 'all' },
      itemIds: src.itemIds,
      difficulty: 'exam',
      gradingMode: config.gradingMode,
      conditions: src.conditions,
      timer: NO_TIMER,
      examId,
      options: src.options,
      gradingRuleVersion: src.gradingRuleVersion,
      now,
    });
    return {
      session: s,
      scenarioId: src.scenarioId,
      notices: src.notices,
      mode: src.mode,
    };
  }
  const src = writtenStepSource(config, seed);
  const s = buildStudySession({
    skillId: src.skillId,
    mode: 'w_write',
    range: { kind: 'manual', itemIds: src.itemIds },
    itemIds: src.itemIds,
    difficulty: 'exam',
    gradingMode: config.gradingMode,
    conditions: {},
    timer: NO_TIMER,
    examId,
    options: src.options,
    gradingRuleVersion: src.gradingRuleVersion,
    now,
  });
  return {
    session: s,
    scenarioId: null,
    notices: src.notices,
    mode: 'w_write' as const,
  };
}

/** 시험 만들기 → 저장 → 시험 화면으로 */
export function startMockExam(config: ExamConfig, scopeNotices: string[] = []): string {
  const exam = createMockExam(config, scopeNotices);
  navigate({ page: 'mock', examId: exam.examId });
  return exam.examId;
}

/** 시험과 단계 세션을 만들어 저장한다(화면 이동 없음) */
export function createMockExam(
  config: ExamConfig,
  scopeNotices: string[] = [],
  now: Date = new Date(),
  seed: number = Math.floor(Math.random() * 2 ** 31),
): ExamSession {
  const examId = newId('exm');
  const resolved: ExamConfig = {
    ...config,
    skillIds: resolveSkills(config, seed),
  };
  const sessions: StudySession<unknown>[] = [];
  const exam = createExam(
    resolved,
    (spec) => {
      const made = makeStepSession(spec, resolved, examId, now, seed);
      sessions.push(made.session);
      return {
        sessionId: made.session.id,
        gradingRuleVersion: made.session.gradingRuleVersion,
        scenarioId: made.scenarioId,
        notices: made.notices,
        mode: made.mode,
      };
    },
    { examId, now, dataVersion: dataVersion(), scopeNotices },
  );
  for (const s of sessions) saveSession(s);
  saveExam(exam);
  return exam;
}

function checklistItemsOf(session: StudySession<unknown>): ChecklistItem[] {
  return session.selectedItemIds.map((id) => getChecklistItem(id)).filter((i): i is ChecklistItem => !!i);
}

const isEmrRecordRow = (itemId: string) => getChecklistItem(itemId)?.type === 'emr_record';

/**
 * 최종 제출 → 단계별 채점 → 결과 저장(결과 ID 고정, 이미 있으면 다시 저장하지 않음) → 시험 채점 완료.
 * 여러 번 불려도 결과가 한 번만 저장된다.
 */
export function finalizeMockExam(examId: string, timedOut: boolean, now: Date = new Date()): ExamSession | undefined {
  let exam = getExam(examId);
  if (!exam) return undefined;
  if (exam.status === 'graded' || exam.status === 'abandoned') return exam;
  exam = markSubmitted(exam, now, timedOut);
  saveExam(exam);
  const resultIds: string[] = [];
  for (const step of exam.steps) {
    const id = examResultId(examId, step.key);
    resultIds.push(id);
    if (getResult(id)) continue;
    const session = getSession<unknown>(step.sessionId);
    if (!session) continue;
    const def = MODE_DEFINITIONS[session.mode];
    const items = step.kind === 'checklist' ? checklistItemsOf(session) : [];
    const out = def.finalize(session, items);
    if (!out) continue;
    const rows = step.kind === 'checklist' ? separateEmrRole(out.rows, isEmrRecordRow) : out.rows;
    const result: StudyResult = buildStudyResult(session, rows, {
      id,
      orderMatters: out.orderMatters,
      now,
      timedOut: step.timedOut || timedOut,
      partialSubmission: out.partial,
      sequence: out.sequence,
      gradingModeUsed: out.gradingModeUsed,
      scenarioId: out.scenarioId ?? step.scenarioId,
    });
    saveResult(result);
    saveSession({
      ...session,
      status: 'submitted',
      submittedAt: now.toISOString(),
      updatedAt: now.toISOString(),
      resultId: id,
    });
  }
  exam = markGraded(exam, resultIds, now);
  saveExam(exam);
  return exam;
}

/** 시험 종료(채점 없이). 답은 세션에 남긴다 */
export function abandonMockExam(examId: string, now: Date = new Date()): void {
  const exam = getExam(examId);
  if (!exam || exam.status === 'graded' || exam.status === 'abandoned') return;
  for (const step of exam.steps) {
    const s = getSession<unknown>(step.sessionId);
    if (s && s.status === 'in_progress') saveSession({ ...s, status: 'abandoned', updatedAt: now.toISOString() });
  }
  saveExam({ ...exam, status: 'abandoned', updatedAt: now.toISOString() });
}

export function examResults(exam: ExamSession): StudyResult[] {
  return exam.steps.map((s) => getResult(examResultId(exam.examId, s.key))).filter((r): r is StudyResult => !!r);
}
