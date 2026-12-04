import { beforeEach, describe, expect, it } from 'vitest';
import { confirmCurrentStep, examResultId, type ExamConfig } from '../../src/engine/exam';
import { createMockExam, finalizeMockExam, abandonMockExam, examResults } from '../../src/features/mock-exam/exam-controller';
import { getChecklist } from '../../src/repositories/database-repository';
import { getExam, isExamOpen, saveExam } from '../../src/storage/exams';
import { memoryStorage, setStorage } from '../../src/storage/local-store';
import { getSession, listSessions, saveSession } from '../../src/storage/sessions';
import { listResults } from '../../src/storage/study-results';

beforeEach(() => setStorage(memoryStorage()));

const T0 = new Date('2026-12-04T09:00:00.000Z');

function cfg(p: Partial<ExamConfig> = {}): ExamConfig {
  return {
    examType: 'custom',
    skillIds: ['im'],
    level: 'exam',
    parts: ['checklist'],
    checklistMethod: 'full_write',
    emrMethod: 'recall',
    writtenScope: 'related',
    writtenCount: 3,
    gradingMode: 'strict_semantic',
    timer: {
      kind: 'none',
      totalMinutes: null,
      partMinutes: {},
      onExpire: 'auto_submit',
    },
    allowRevisit: false,
    ...p,
  };
}

describe('종합시험 컨트롤러', () => {
  it('시작하면 단계 세션을 examId와 함께 저장한다(시드·문제 고정 → 새로고침 뒤 같은 문제)', () => {
    const exam = createMockExam(cfg({ checklistMethod: 'assemble' }), [], T0, 42);
    const s = getSession(exam.steps[0]!.sessionId)!;
    expect(s.examId).toBe(exam.examId);
    expect(s.difficulty).toBe('exam');
    expect(s.timer.kind).toBe('none');
    // 다시 읽어도 같은 카드 순서(저장된 modeState)
    expect(getSession(exam.steps[0]!.sessionId)!.modeState).toEqual(s.modeState);
    expect(getExam(exam.examId)!.gradingRuleVersions[s.id]).toBe(s.gradingRuleVersion);
  });

  it('최종 제출 전에는 결과를 저장하지 않는다', () => {
    const exam = createMockExam(cfg(), [], T0, 1);
    saveExam(confirmCurrentStep(exam, T0));
    expect(listResults()).toHaveLength(0);
    expect(isExamOpen(exam.examId)).toBe(true);
  });

  it('최종 제출: 미완성 답안도 채점하고, 두 번 제출해도 결과는 한 번만 저장된다', () => {
    const exam = createMockExam(cfg(), [], T0, 1);
    const s = getSession<{ style: string; lines: string[]; text: string }>(exam.steps[0]!.sessionId)!;
    const lines = getChecklist('im')
      .slice(0, 5)
      .map((i) => i.originalText);
    saveSession({ ...s, modeState: { ...s.modeState, lines } });
    const done = finalizeMockExam(exam.examId, false, T0)!;
    expect(done.status).toBe('graded');
    expect(done.resultIds).toEqual([examResultId(exam.examId, 'im:checklist')]);
    const r = listResults();
    expect(r).toHaveLength(1);
    expect(r[0]!.examId).toBe(exam.examId);
    expect(r[0]!.rows.filter((x) => x.status === 'correct').length).toBeGreaterThanOrEqual(5);
    expect(r[0]!.rows.some((x) => x.status === 'missing')).toBe(true);
    finalizeMockExam(exam.examId, false, T0);
    expect(listResults()).toHaveLength(1);
    expect(isExamOpen(exam.examId)).toBe(false);
    expect(examResults(getExam(exam.examId)!)).toHaveLength(1);
  });

  it('체크리스트 EMR 기록 행에는 역할 분리 안내가 붙는다(기록 내용은 EMR 영역에서 평가)', () => {
    const exam = createMockExam(cfg(), [], T0, 1);
    finalizeMockExam(exam.examId, false, T0);
    const emrRow = listResults()[0]!.rows.find((x) => x.itemId === 'im:25')!;
    expect(emrRow.feedback.some((f) => f.includes('EMR 영역에서 따로 평가'))).toBe(true);
  });

  it('시험 종료(채점 안 함): 답은 지우지 않고, 다시 진행 중으로 돌아가지 않는다', () => {
    const exam = createMockExam(cfg(), [], T0, 1);
    abandonMockExam(exam.examId, T0);
    expect(getExam(exam.examId)!.status).toBe('abandoned');
    expect(listSessions().find((x) => x.id === exam.steps[0]!.sessionId)!.status).toBe('abandoned');
    saveExam({ ...exam, status: 'in_progress' });
    expect(getExam(exam.examId)!.status).toBe('abandoned');
    expect(finalizeMockExam(exam.examId, false, T0)!.status).toBe('abandoned');
  });

  it('EMR 사례 단계: 검토된(연습) 사례로 만들고, 사례 ID·영역이 결과에 남는다', () => {
    const exam = createMockExam(cfg({ skillIds: ['iv'], parts: ['emr'], emrMethod: 'case' }), [], T0, 1);
    const step = exam.steps[0]!;
    expect(step.mode).toBe('emr_case');
    expect(step.scenarioId).toBeTruthy();
    expect(step.notices.join(' ')).toContain('검토 전 가상 연습 사례');
    finalizeMockExam(exam.examId, false, T0);
    const r = listResults()[0]!;
    expect(r.domain).toBe('emr');
    expect(r.scenarioId).toBe(step.scenarioId);
    expect(r.rows.every((x) => x.status === 'unanswered' || x.status === 'not_applicable' || x.status === 'missing' || x.status === 'ungraded')).toBe(true);
  });

  it('임상 검토 대기 사례만 있는 실습(수혈)은 사례 기반 EMR 단계를 만들지 않는다(몰래 바꾸지 않음)', () => {
    expect(() => createMockExam(cfg({ skillIds: ['transfusion'], parts: ['emr'], emrMethod: 'case' }), [], T0, 1)).toThrow();
  });

  it('수기 단계: 관련 주제만, 임상 안전 보류 주제는 내지 않고, 요청 수보다 적으면 가용 수만', () => {
    const exam = createMockExam(cfg({ skillIds: ['transfusion'], parts: ['written'], writtenCount: 30 }), [], T0, 7);
    const s = getSession(exam.steps[0]!.sessionId)!;
    expect(s.mode).toBe('w_write');
    expect(s.selectedItemIds.length).toBeGreaterThan(0);
    for (const id of s.selectedItemIds) expect(id.startsWith('w:transfusion-')).toBe(false);
    expect(exam.steps[0]!.notices.join(' ')).toContain('출제하지 않은 주제');
    expect(s.selectedItemIds.length).toBeLessThan(30);
  });

  it('전체 종합시험: 체크리스트 → EMR → 수기를 제출하면 세 영역 결과가 저장된다', () => {
    const exam = createMockExam(cfg({ examType: 'full', parts: ['checklist', 'emr', 'written'], emrMethod: 'recall', writtenCount: 2 }), [], T0, 3);
    expect(exam.steps.map((x) => x.kind)).toEqual(['checklist', 'emr', 'written']);
    finalizeMockExam(exam.examId, false, T0);
    const domains = listResults().map((r) => r.domain).sort();
    expect(domains).toEqual(['checklist', 'emr', 'written']);
    for (const r of listResults()) expect(r.examId).toBe(exam.examId);
  });
});

