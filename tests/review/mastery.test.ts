import { describe, expect, it } from 'vitest';
import {
  applyAttempt,
  attemptsFromResult,
  canJudgeManually,
  DEFAULT_MASTERY_SETTINGS,
  errorTypesOf,
  isDue,
  isInNotebook,
  masteryClass,
  neighborWindow,
  planRetests,
  rebuildItems,
  recommendations,
  skillReadiness,
  startOfDay,
  areaAccuracy,
  type AttemptEntry,
} from '../../src/engine/mastery';
import { row, result } from './helpers';

const S = DEFAULT_MASTERY_SETTINGS;
const DAY = 86_400_000;

function at(day: number, hour = 10): string {
  return new Date(2026, 11, 1 + day, hour).toISOString();
}

describe('시도 기록(attemptsFromResult)', () => {
  it('보기 선택·자유서술·자기평가를 서로 다른 근거로 남긴다', () => {
    const choice = attemptsFromResult(result([row('oral:2', { judgedBy: 'choice' })], { mode: 'next_choice', difficulty: 'basic' }))[0]!;
    const free = attemptsFromResult(result([row('oral:2')], { mode: 'full_write' }))[0]!;
    const self = attemptsFromResult(result([row('oral:2', { judgedBy: 'self', status: 'ungraded' })], { mode: 'cover', difficulty: 'basic', selfRatings: { 'oral:2': 'forgot' } }))[0]!;
    expect(choice.evidence).toBe('choice');
    expect(free.evidence).toBe('free_text');
    expect(self.evidence).toBe('self');
    expect(self.outcome).toBe('wrong');
    expect(self.selfRating).toBe('forgot');
  });

  it('검토 필요·미채점·안전 보류는 판정 보류(pending)이며 확정 오답이 아니다', () => {
    const r = result([
      row('oral:2', { status: 'uncertain', reviewReason: '판단 불확실' }),
      row('oral:3-1', { status: 'ungraded' }),
      row('oral:3-2', { status: 'ungraded', ruleStatus: 'clinical_hold' }),
    ]);
    const [u, g, h] = attemptsFromResult(r);
    expect(u!.outcome).toBe('pending');
    expect(u!.errorTypes).toContain('review_uncertain');
    expect(g!.errorTypes).toContain('rule_missing');
    expect(h!.errorTypes).toContain('clinical_hold');
    expect(canJudgeManually(u!)).toBe(true);
    expect(canJudgeManually(g!)).toBe(false);
    expect(canJudgeManually(h!)).toBe(false);
    const items = rebuildItems([u!, g!, h!], S);
    expect(Object.values(items).every((i) => i.incorrectCount === 0 && i.masteryScore === null)).toBe(true);
    expect(Object.values(items).some(isInNotebook)).toBe(false);
  });

  it('누락·순서 오류·손위생 누락을 오류 유형으로 나눈다', () => {
    const [miss, order, hh] = attemptsFromResult(
      result([row('oral:2', { status: 'missing' }), row('oral:3-1', { status: 'correct', orderError: true }), row('oral:1', { status: 'missing' })]),
    );
    expect(miss!.errorTypes).toEqual(['cl_missing_action']);
    expect(miss!.outcome).toBe('wrong');
    expect(order!.errorTypes).toEqual(['cl_order']);
    expect(order!.outcome).toBe('partial');
    expect(hh!.errorTypes).toEqual(['cl_repeated_missing']);
  });

  it('결과를 만든 쪽이 채운 errorTypes를 우선 쓴다', () => {
    expect(errorTypesOf('emr', row('emr:im:injection-site', { status: 'incorrect', errorTypes: ['emr_site_wrong'] }))).toEqual(['emr_site_wrong']);
  });

  it('학습 모드에서 넘긴 문제는 판정하지 않고, 실전에서 비운 답은 오답으로 본다', () => {
    const learn = attemptsFromResult(result([row('oral:2', { status: 'unanswered' })], { mode: 'next_choice', difficulty: 'basic' }))[0]!;
    const exam = attemptsFromResult(result([row('oral:2', { status: 'unanswered' })], { mode: 'step_write', difficulty: 'exam' }))[0]!;
    expect(learn.outcome).toBe('none');
    expect(exam.outcome).toBe('wrong');
  });
});

function attemptsAt(days: number[], status: 'correct' | 'missing', mode: 'full_write' | 'next_choice' = 'full_write', itemId = 'oral:2'): AttemptEntry[] {
  return days.flatMap((d) =>
    attemptsFromResult(result([row(itemId, { status, judgedBy: mode === 'next_choice' ? 'choice' : 'auto' })], { mode, at: at(d), difficulty: mode === 'next_choice' ? 'basic' : 'exam' })),
  );
}

describe('오답노트 항목(applyAttempt)', () => {
  it('같은 시도를 두 번 반영하지 않는다', () => {
    const [a] = attemptsAt([0], 'missing');
    const once = applyAttempt(undefined, a!, S);
    expect(applyAttempt(once, a!, S)).toBe(once);
    expect(once.incorrectCount).toBe(1);
  });

  it('나중에 맞혀도 첫 오답 기록·누적 오답 수를 지우지 않는다', () => {
    const items = rebuildItems([...attemptsAt([0], 'missing'), ...attemptsAt([1, 2], 'correct')], S);
    const it = items['oral:2']!;
    expect(it.firstIncorrectAt).toBe(new Date(at(0)).getTime());
    expect(it.incorrectCount).toBe(1);
    expect(it.correctCount).toBe(2);
    expect(it.consecutiveCorrectCount).toBe(2);
    expect(it.attemptIds).toHaveLength(3);
  });

  it('같은 문구의 반복 손위생도 원본 ID가 달라 각각 따로 남는다', () => {
    const a = attemptsFromResult(result([row('oral:1', { status: 'missing' }), row('oral:2', { status: 'missing' })]));
    const items = rebuildItems(a, S);
    expect(Object.keys(items).sort()).toEqual(['oral:1', 'oral:2']);
  });
});

describe('숙련도와 복습 간격', () => {
  it('오답은 당일 복습, 정답은 1 → 3 → 7 → 14일', () => {
    const wrong = rebuildItems(attemptsAt([0], 'missing'), S)['oral:2']!;
    expect(isDue(wrong, new Date(at(0)).getTime())).toBe(true);
    const days = [0, 1, 4, 11];
    const expectGap = [1, 3, 7, 14];
    let acc: AttemptEntry[] = [];
    days.forEach((d, k) => {
      acc = [...acc, ...attemptsAt([d], 'correct')];
      const item = rebuildItems(acc, S)['oral:2']!;
      expect(item.nextReviewAt).toBe(startOfDay(new Date(at(d)).getTime()) + expectGap[k]! * DAY);
    });
  });

  it('오답이 나오면 간격이 다시 짧아진다', () => {
    const item = rebuildItems([...attemptsAt([0, 1, 4], 'correct'), ...attemptsAt([11], 'missing')], S)['oral:2']!;
    expect(item.intervalStep).toBe(0);
    expect(item.nextReviewAt).toBe(new Date(at(11)).getTime());
  });

  it('한 번 맞혔다고 숙달이 아니다. 무힌트 연속 정답이 쌓여야 숙달', () => {
    const one = rebuildItems(attemptsAt([0], 'correct'), S)['oral:2']!;
    expect(masteryClass(one, S, new Date(at(0)).getTime())).not.toBe('mastered');
    const three = rebuildItems(attemptsAt([0, 1, 4], 'correct'), S)['oral:2']!;
    expect(three.freeTextStreak).toBe(3);
    expect(three.masteryScore).toBeGreaterThanOrEqual(S.masteredScore);
    expect(masteryClass(three, S, new Date(at(4)).getTime())).toBe('mastered');
    // 복습일이 지나면 복습 필요
    expect(masteryClass(three, S, new Date(at(30)).getTime())).toBe('due');
  });

  it('보기 선택 정답은 숙달로 올라가지 않고 간격도 nonFreeTextMaxStep까지만', () => {
    const item = rebuildItems(attemptsAt([0, 1, 4, 8, 12], 'correct', 'next_choice'), S)['oral:2']!;
    expect(item.freeTextStreak).toBe(0);
    expect(item.intervalStep).toBe(S.nonFreeTextMaxStep);
    expect(masteryClass(item, S, new Date(at(12)).getTime())).not.toBe('mastered');
    // 같은 횟수 무힌트 정답보다 점수가 낮다(근거 가중치)
    const free = rebuildItems(attemptsAt([0, 1, 4, 8, 12], 'correct'), S)['oral:2']!;
    expect(item.masteryScore!).toBeLessThan(free.masteryScore!);
  });

  it('기록이 없으면 미학습, 오답 직후는 취약', () => {
    expect(masteryClass(undefined, S, 0)).toBe('unlearned');
    const w = rebuildItems(attemptsAt([0], 'missing'), S)['oral:2']!;
    expect(masteryClass(w, S, new Date(at(0)).getTime())).toBe('weak');
  });

  it('검토 필요 답안의 사용자 판정은 자동 판정과 따로 반영된다', () => {
    const a = attemptsFromResult(result([row('oral:2', { status: 'uncertain', reviewReason: '?' })], { at: at(0) }));
    const before = rebuildItems(a, S)['oral:2']!;
    expect(before.pendingCount).toBe(1);
    const after = rebuildItems(a, S, [{ attemptId: a[0]!.id, verdict: 'wrong', at: 1 }])['oral:2']!;
    expect(after.incorrectCount).toBe(1);
    expect(a[0]!.outcome).toBe('pending'); // 자동 판정은 그대로
  });

  it('실제 술기 평가는 웹 자동 채점과 따로 세고 기본 가중치 0', () => {
    const a = attemptsFromResult(result([row('oral:2', { status: 'incorrect', judgedBy: 'peer' })], { mode: 'full_write' }));
    const item = rebuildItems(a, S)['oral:2']!;
    expect(item.peer.wrong).toBe(1);
    expect(item.incorrectCount).toBe(0);
    expect(item.masteryScore).toBeNull();
  });
});

describe('재시험 계획', () => {
  it('순서 오류는 앞뒤 ±2 행을 묶은 구간 조립', () => {
    const items = Object.values(rebuildItems(attemptsFromResult(result([row('oral:3-2', { status: 'correct', orderError: true })])), S));
    const plans = planRetests(items);
    expect(plans).toHaveLength(1);
    expect(plans[0]!.mode).toBe('assemble');
    expect(plans[0]!.itemIds).toEqual(neighborWindow(['oral:3-2']));
    expect(plans[0]!.itemIds).toEqual(['oral:2', 'oral:3-1', 'oral:3-2', 'oral:3-3', 'oral:3-4']);
  });

  it('손위생 누락 재시험도 그 손위생 앞뒤 행동과 묶는다(처음 행이면 뒤쪽만)', () => {
    expect(neighborWindow(['oral:1'])).toEqual(['oral:1', 'oral:2', 'oral:3-1']);
  });

  it('EMR 누락은 그 실습 EMR 기록 항목 전체를 무힌트로 다시 쓴다', () => {
    const a = attemptsFromResult(result([row('emr:im:injection-site', { status: 'missing' })], { mode: 'emr_recall', skillId: 'im' }));
    const plans = planRetests(Object.values(rebuildItems(a, S)));
    expect(plans[0]!.mode).toBe('emr_recall');
    expect(plans[0]!.itemIds).toContain('emr:im:signature');
    expect(plans[0]!.itemIds.length).toBeGreaterThan(5);
  });

  it('수기 계산 주제는 계산 문제, 다른 주제는 자유서술', () => {
    const a = attemptsFromResult(
      result([row('w:iv-rate', { status: 'incorrect' }), row('w:im-sites', { status: 'partial' })], { mode: 'w_write', skillId: 'written' }),
    );
    const plans = planRetests(Object.values(rebuildItems(a, S)));
    expect(plans.find((p) => p.mode === 'w_calc')!.itemIds).toEqual(['w:iv-rate']);
    expect(plans.find((p) => p.mode === 'w_write')!.itemIds).toEqual(['w:im-sites']);
  });
});

describe('추천·통계', () => {
  it('기록이 없으면 추천도 없다(가짜 추천 금지)', () => {
    expect(recommendations([], [], [], S, Date.now())).toEqual([]);
  });

  it('반복 오답 행동을 이유와 함께 먼저 추천한다', () => {
    const a = attemptsAt([0, 1], 'missing');
    const items = Object.values(rebuildItems(a, S));
    const recs = recommendations(items, a, [], S, new Date(at(1, 12)).getTime());
    expect(recs[0]!.priority).toBe(1);
    expect(recs[0]!.reasons[0]).toContain('2회');
    expect(recs[0]!.plan.itemIds).toContain('oral:2');
  });

  it('시험하지 않은 영역은 0이 아니라 기록 없음(null)', () => {
    const r = skillReadiness('iv', {}, [], [], new Set(), S, Date.now());
    expect(r.checklistMastery).toBeNull();
    expect(r.order.value).toBeNull();
    expect(r.emrRecall.value).toBeNull();
    expect(r.lastExamRate).toBeNull();
    expect(r.untestedRows).toBe(r.rowCount);
    const area = areaAccuracy([]);
    expect(area.written.value).toBeNull();
  });

  it('자기평가는 영역 정확도에 섞지 않는다', () => {
    const self = attemptsFromResult(result([row('oral:2', { judgedBy: 'self', status: 'ungraded' })], { mode: 'cover', difficulty: 'basic', selfRatings: { 'oral:2': 'remembered' } }));
    expect(areaAccuracy(self).order.value).toBeNull();
  });
});
