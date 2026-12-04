import { describe, expect, it } from 'vitest';
import { createSession, recordAttempt, type StudySession } from '../../src/engine/learning';
import { getChecklist, getChecklistItem } from '../../src/repositories/database-repository';
import { coverFinalize, coverInit, isMasked, maskRanges, rate, restart, type CoverState } from '../../src/features/modes/cover/cover-logic';
import { nextChoiceFinalize, nextChoiceInit, isCorrectChoice, questionKeyOf, type NextChoiceState } from '../../src/features/modes/next-choice/next-choice-logic';
import { buildActionBoard } from '../../src/engine/learning';

function session<S>(mode: 'cover' | 'next_choice', ids: string[], st: S, difficulty: 'basic' | 'exam' = 'basic'): StudySession<S> {
  return createSession({ skillId: ids[0]!.split(':')[0]!, mode, range: { kind: 'all' }, selectedItemIds: ids, difficulty, modeState: st, seed: 11 });
}

describe('B 가리기 암기', () => {
  const items = getChecklist('iv').slice(0, 5);
  const init = () => coverInit({ skillId: 'iv', items, seed: 1, difficulty: 'basic', conditions: {}, options: { scope: 'current', style: 'full' } });
  it('가리는 범위', () => {
    expect(isMasked('current', 0, 1, false)).toBe(false);
    expect(isMasked('current', 1, 1, false)).toBe(true);
    expect(isMasked('current', 1, 1, true)).toBe(false);
    expect(isMasked('current', 2, 1, false)).toBe(false);
    expect(isMasked('after', 2, 1, false)).toBe(true);
    expect(isMasked('all', 0, 1, false)).toBe(true);
  });
  it('숫자·단위만 가리기는 숫자 부분만, 핵심 표현 가리기는 원문 속 위치만', () => {
    const it19 = getChecklistItem('iv:19')!;
    const num = maskRanges(it19, 'numbers').map(([s, e]) => it19.originalText.slice(s, e));
    expect(num.some((t) => t.includes('5-8cm'))).toBe(true);
    expect(num.every((t) => /\d/.test(t))).toBe(true);
    const kw = maskRanges(it19, 'keywords');
    expect(kw.length).toBeGreaterThan(0);
    for (const [s, e] of kw) expect(e).toBeGreaterThan(s);
  });
  it('자기평가는 selfRatings에, 시도 기록에 남고, 결과 점수에 섞이지 않는다', () => {
    let s = session('cover', items.map((i) => i.id), init());
    s = rate(s, items[0]!.id, 'forgot');
    s = rate(s, items[1]!.id, 'remembered');
    expect(s.selfRatings[items[0]!.id]).toBe('forgot');
    expect(s.attemptHistory).toHaveLength(2);
    expect(s.modeState.pos).toBe(2);
    const out = coverFinalize(s, items);
    expect(out.rows.every((r) => r.judgedBy === 'self')).toBe(true);
    expect(out.gradingModeUsed).toBe(false);
    expect(out.partial).toBe(true);
  });
  it('끝까지 평가하면 요약, 약한 항목만 다시', () => {
    let s = session<CoverState>('cover', items.map((i) => i.id), init());
    items.forEach((it, k) => (s = rate(s, it.id, k % 2 ? 'partial' : 'remembered')));
    expect(s.modeState.phase).toBe('summary');
    const again = restart(s, 'weak', items.map((i) => i.id));
    expect(again.modeState.queue).toEqual([items[1]!.id, items[3]!.id]);
    expect(again.modeState.round).toBe(2);
    expect(again.selfRatings[items[0]!.id]).toBe('remembered'); // 이전 평가 보존
  });
});

describe('C 다음 행동 선택', () => {
  it('학습: 첫 선택으로 판정(다시 골라 맞혀도 첫 오답은 오답)', () => {
    const items = getChecklist('im').slice(0, 3);
    let s = session<NextChoiceState>('next_choice', items.map((i) => i.id), nextChoiceInit({ skillId: 'im', items, seed: 1, difficulty: 'basic', conditions: {}, options: { optionCount: 4 } }));
    s = recordAttempt(s, questionKeyOf(items[0]!.id), items[0]!.id, '틀린 보기', false);
    s = recordAttempt(s, questionKeyOf(items[0]!.id), items[0]!.id, items[0]!.originalText, true);
    s = recordAttempt(s, questionKeyOf(items[1]!.id), items[1]!.id, items[1]!.originalText, true);
    const out = nextChoiceFinalize(s, items);
    expect(out.rows[0]!.status).toBe('incorrect');
    expect(out.rows[0]!.firstAttemptCorrect).toBe(false);
    expect(out.rows[1]!.status).toBe('correct');
    expect(out.rows[2]!.status).toBe('unanswered');
    expect(out.partial).toBe(true);
  });
  it('같은 행동 묶음(같은 종류 손위생)을 고르면 정답', () => {
    expect(isCorrectChoice('iv:11', 'iv:18')).toBe(true);
    expect(isCorrectChoice('iv:11', 'iv:1')).toBe(false);
  });
  it('실전: 고른 순서를 전체 순서 채점으로 채점, 정답 순서면 모두 정답', () => {
    const items = getChecklist('id');
    const init = nextChoiceInit({ skillId: 'id', items, seed: 3, difficulty: 'exam', conditions: {}, options: {} });
    let s = session<NextChoiceState>('next_choice', items.map((i) => i.id), init, 'exam');
    const board = buildActionBoard(items, s.seed);
    const keyOf = new Map(board.flatMap((b) => b.itemIds.map((id) => [id, b.actionKey] as const)));
    s = { ...s, modeState: { ...s.modeState, picks: items.map((i) => keyOf.get(i.id)!) } };
    const out = nextChoiceFinalize(s, items);
    expect(out.orderMatters).toBe(true);
    expect(out.rows.every((r) => r.status === 'correct' && !r.orderError)).toBe(true);
  });
  it('실전: 아무것도 고르지 않고 제출하면 모두 누락, 정확도 0', () => {
    const items = getChecklist('sc').slice(0, 5);
    const s = session<NextChoiceState>('next_choice', items.map((i) => i.id), nextChoiceInit({ skillId: 'sc', items, seed: 3, difficulty: 'exam', conditions: {}, options: {} }), 'exam');
    const out = nextChoiceFinalize(s, items);
    expect(out.rows.every((r) => r.status === 'missing')).toBe(true);
  });
});
