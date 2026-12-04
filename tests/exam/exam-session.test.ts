import { describe, expect, it } from 'vitest';
import {
  applyExpiry,
  buildExamReport,
  canEditStep,
  checkExpiry,
  confirmCurrentStep,
  createExam,
  examPhaseOf,
  examRemainingMs,
  examResultId,
  goToStep,
  markSubmitted,
  planExamSteps,
  separateEmrRole,
  weightedAccuracy,
  type ExamConfig,
} from '../../src/engine/exam';
import type { ResultRow, StudyResult } from '../../src/engine/learning';

const T0 = new Date('2026-12-04T09:00:00.000Z');
const at = (min: number) => new Date(T0.getTime() + min * 60_000);

function config(p: Partial<ExamConfig> = {}): ExamConfig {
  return {
    examType: 'full',
    skillIds: ['im'],
    level: 'exam',
    parts: ['checklist', 'emr', 'written'],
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

function make(c: ExamConfig, now = T0) {
  let n = 0;
  return createExam(
    c,
    (spec) => ({
      sessionId: `ses_${++n}_${spec.kind}`,
      gradingRuleVersion: 'v1',
      scenarioId: null,
      notices: [],
      mode: spec.mode,
    }),
    {
      examId: 'exm_1',
      now,
      dataVersion: '1.0.0',
    },
  );
}

describe('종합시험 단계 계획', () => {
  it('실습마다 체크리스트 → EMR, 마지막에 수기 한 번', () => {
    const steps = planExamSteps({
      skillIds: ['im', 'iv'],
      parts: ['checklist', 'emr', 'written'],
      checklistMethod: 'assemble',
      emrMethod: 'case',
    });
    expect(steps.map((s) => s.key)).toEqual(['im:checklist', 'im:emr', 'iv:checklist', 'iv:emr', 'written']);
    expect(steps.map((s) => s.mode)).toEqual(['assemble', 'emr_case', 'assemble', 'emr_case', 'w_write']);
  });
  it('시험 유형의 단계만 포함', () => {
    const steps = planExamSteps({
      skillIds: ['oral'],
      parts: ['emr', 'written'],
      checklistMethod: 'full_write',
      emrMethod: 'recall',
    });
    expect(steps.map((s) => s.kind)).toEqual(['emr', 'written']);
  });
});

describe('단계 전환', () => {
  it('시작하면 첫 단계가 진행 중, 확정하면 다음 단계, 다 끝나면 검토', () => {
    let e = make(config());
    expect(examPhaseOf(e)).toBe('checklist');
    expect(e.steps[0]!.status).toBe('active');
    e = confirmCurrentStep(e, at(1));
    expect(examPhaseOf(e)).toBe('emr');
    e = confirmCurrentStep(e, at(2));
    expect(examPhaseOf(e)).toBe('written');
    e = confirmCurrentStep(e, at(3));
    expect(examPhaseOf(e)).toBe('review');
  });
  it('실전(수정 불가): 확정한 단계로 돌아가 고칠 수 없다', () => {
    let e = make(config({ allowRevisit: false }));
    e = confirmCurrentStep(e, at(1));
    expect(goToStep(e, 0, at(2)).currentStep).toBe(1);
    expect(canEditStep(e, 0, at(2))).toBe(false);
    expect(canEditStep(e, 1, at(2))).toBe(true);
  });
  it('연습(수정 허용): 확정한 단계로 돌아가 고칠 수 있다. 시작 안 한 단계로는 건너뛰지 못한다', () => {
    let e = make(config({ allowRevisit: true }));
    expect(goToStep(e, 2, at(0)).currentStep).toBe(0);
    e = confirmCurrentStep(e, at(1));
    e = goToStep(e, 0, at(2));
    expect(e.currentStep).toBe(0);
    expect(canEditStep(e, 0, at(2))).toBe(true);
  });
  it('최종 제출은 한 번만(다시 표시해도 그대로)', () => {
    const e = markSubmitted(make(config()), at(5), false);
    expect(e.status).toBe('submitted');
    expect(e.steps.every((s) => s.status === 'confirmed')).toBe(true);
    expect(markSubmitted(e, at(9), true)).toBe(e);
    expect(confirmCurrentStep(e, at(9))).toBe(e);
  });
  it('단계 결과 ID는 시험·단계로 고정(중복 저장 방지)', () => {
    expect(examResultId('exm_1', 'im:checklist')).toBe(examResultId('exm_1', 'im:checklist'));
    expect(examResultId('exm_1', 'im:checklist')).not.toBe(examResultId('exm_1', 'im:emr'));
  });
});

describe('시간', () => {
  it('전체 시간: 마감 시각 기준 남은 시간, 지나면 자동 제출', () => {
    const e = make(
      config({
        timer: {
          kind: 'total',
          totalMinutes: 30,
          partMinutes: {},
          onExpire: 'auto_submit',
        },
      }),
    );
    expect(e.deadlineAt).toBe(at(30).toISOString());
    expect(examRemainingMs(e, at(10))).toBe(20 * 60_000);
    expect(checkExpiry(e, at(29)).kind).toBe('none');
    expect(checkExpiry(e, at(31)).kind).toBe('total_auto_submit');
  });
  it('전체 시간(lock): 입력 잠금, 답은 그대로', () => {
    const e = make(
      config({
        timer: {
          kind: 'total',
          totalMinutes: 5,
          partMinutes: {},
          onExpire: 'lock',
        },
      }),
    );
    const a = checkExpiry(e, at(6));
    expect(a.kind).toBe('total_locked');
    const locked = applyExpiry(e, a, at(6));
    expect(locked.locked).toBe(true);
    expect(canEditStep(locked, 0, at(6))).toBe(false);
    expect(checkExpiry(locked, at(7)).kind).toBe('none');
  });
  it('단계 시간: 단계를 시작할 때 마감을 정하고, 지나면 그 단계만 확정하고 다음으로', () => {
    let e = make(
      config({
        timer: {
          kind: 'per_part',
          totalMinutes: null,
          partMinutes: { checklist: 7, emr: 3 },
          onExpire: 'auto_submit',
        },
      }),
    );
    expect(e.steps[0]!.deadlineAt).toBe(at(7).toISOString());
    expect(e.steps[1]!.deadlineAt).toBeNull();
    const a = checkExpiry(e, at(8));
    expect(a).toEqual({ kind: 'part_auto_confirm', stepIndex: 0 });
    e = applyExpiry(e, a, at(8));
    expect(e.steps[0]!.timedOut).toBe(true);
    expect(e.steps[1]!.status).toBe('active');
    expect(e.steps[1]!.deadlineAt).toBe(at(11).toISOString());
    // 제한 없는 단계(수기)는 마감 없음
    e = confirmCurrentStep(e, at(9));
    expect(e.steps[2]!.deadlineAt).toBeNull();
  });
  it('남은 시간은 전체·단계 마감 중 이른 것', () => {
    const e = make(
      config({
        timer: {
          kind: 'per_part',
          totalMinutes: null,
          partMinutes: { checklist: 7 },
          onExpire: 'auto_submit',
        },
      }),
    );
    expect(examRemainingMs(e, at(2))).toBe(5 * 60_000);
  });
});

function row(p: Partial<ResultRow>): ResultRow {
  return {
    key: p.itemId ?? 'k',
    itemId: 'im:1',
    number: '1',
    order: 1,
    originalText: '',
    userAnswer: '',
    userPosition: 1,
    status: 'correct',
    orderError: false,
    matchedConcepts: [],
    missingConcepts: [],
    incorrectConcepts: [],
    numericErrors: [],
    contradictions: [],
    reviewReason: null,
    feedback: [],
    judgedBy: 'auto',
    firstAttemptCorrect: null,
    ruleStatus: null,
    ...p,
  };
}

describe('EMR 중복 감점 방지', () => {
  const isEmr = (id: string) => id === 'im:25';
  it('체크리스트 EMR 기록 행: 기록 행동을 했으면 세부 항목 누락으로 감점하지 않는다', () => {
    const [r] = separateEmrRole(
      [
        row({
          itemId: 'im:25',
          status: 'partial',
          missingConcepts: ['주사부위'],
          errorTypes: ['cl_detail_missing'],
        }),
      ],
      isEmr,
    );
    expect(r!.status).toBe('correct');
    expect(r!.missingConcepts).toEqual([]);
    expect(r!.errorTypes).toEqual([]);
  });
  it('기록 행동 자체를 빠뜨렸거나 반대 행동이면 그대로', () => {
    const rows = separateEmrRole(
      [
        row({ itemId: 'im:25', status: 'missing', userPosition: null }),
        row({
          itemId: 'im:25',
          key: 'x',
          status: 'partial',
          contradictions: ['반대'],
        }),
      ],
      isEmr,
    );
    expect(rows.map((r) => r.status)).toEqual(['missing', 'partial']);
  });
  it('다른 행은 바꾸지 않는다', () => {
    const r0 = row({ itemId: 'im:3', status: 'partial' });
    expect(separateEmrRole([r0], isEmr)[0]).toBe(r0);
  });
});

function result(sessionId: string, rows: ResultRow[], summary: Partial<StudyResult['summary']>): StudyResult {
  return {
    id: `res_${sessionId}`,
    sessionId,
    skillId: 'im',
    mode: 'full_write',
    difficulty: 'exam',
    gradingMode: 'strict_semantic',
    selectedItemIds: [],
    conditions: {},
    startedAt: T0.toISOString(),
    finishedAt: T0.toISOString(),
    durationSec: 0,
    timedOut: false,
    partialSubmission: false,
    rows,
    summary: {
      evaluated: 0,
      correct: 0,
      partial: 0,
      incorrect: 0,
      missing: 0,
      orderErrors: 0,
      review: 0,
      ungraded: 0,
      notApplicable: 0,
      actionAccuracy: null,
      orderAccuracy: null,
      firstAttemptAccuracy: null,
      duplicates: null,
      extras: null,
      practiceScore: null,
      maxPracticeScore: null,
      ...summary,
    },
    selfRatings: {},
    extraStatements: [],
    scoreDisclaimer: '',
    dataVersion: '1',
    gradingRuleVersion: null,
  };
}

describe('통합 채점 정리', () => {
  const e = make(config());
  const ids = e.steps.map((s) => s.sessionId);
  const rs = [
    result(ids[0]!, [row({}), row({ status: 'partial' }), row({ status: 'not_applicable', userPosition: null })], {
      evaluated: 2,
      correct: 1,
      partial: 1,
      notApplicable: 1,
      orderAccuracy: 1,
      practiceScore: 3,
      maxPracticeScore: 4,
    }),
    result(ids[1]!, [row({}), row({ status: 'missing' })], {
      evaluated: 2,
      correct: 1,
      missing: 1,
      practiceScore: 2,
      maxPracticeScore: 4,
    }),
    result(ids[2]!, [row({ status: 'uncertain' }), row({ status: 'ungraded' })], { review: 1, ungraded: 1 }),
  ];
  const report = buildExamReport(e, rs);
  it('영역을 따로 낸다', () => {
    expect(report.parts.map((p) => p.kind)).toEqual(['checklist', 'emr', 'written']);
    expect(report.parts[0]!.accuracy).toBeCloseTo(0.75);
    expect(report.parts[1]!.accuracy).toBeCloseTo(0.5);
  });
  it('평가 행이 없는 영역(검토 필요·미채점만)은 정확도 null, 0%로 꾸미지 않는다', () => {
    expect(report.parts[2]!.accuracy).toBeNull();
    expect(report.reviewCount).toBe(1);
    expect(report.ungradedCount).toBe(1);
  });
  it('평가 가능 범위는 해당 없음을 뺀 행 대비 확정 평가 행', () => {
    expect(report.evaluableRatio).toBeCloseTo(4 / 6);
    expect(report.practiceScore).toBe(5);
    expect(report.maxPracticeScore).toBe(8);
  });
  it('학습용 가중치는 정확도가 있는 영역만', () => {
    expect(weightedAccuracy(report, { checklist: 1, emr: 1, written: 1 })).toBeCloseTo(0.625);
    expect(weightedAccuracy(report, {})).toBeNull();
  });
});
