import { createSession, summarize } from '../../src/engine/learning';
import { getChecklist } from '../../src/repositories/database-repository';
import { answerLines, fullWriteFinalize, fullWriteInit, type FullWriteState } from '../../src/features/modes/full-write/logic';

/** 전체 자유서술 실전(H). */

function session(skillId: string, state: Partial<FullWriteState>, options: Record<string, string> = {}) {
  const items = getChecklist(skillId);
  const base = createSession<FullWriteState>({
    skillId,
    mode: 'full_write',
    range: { kind: 'all' },
    selectedItemIds: items.map((i) => i.id),
    difficulty: 'exam',
    seed: 7,
    modeState: fullWriteInit({ skillId, items, seed: 7, difficulty: 'exam', conditions: {}, options }),
  });
  return { s: { ...base, modeState: { ...base.modeState, ...state } }, items };
}

describe('전체 자유서술 실전', () => {
  it('입력 방식 기본값은 행동별 칸, 선택하면 큰 입력창', () => {
    expect(fullWriteInit({ skillId: 'oral', items: [], seed: 1, difficulty: 'exam', conditions: {}, options: {} }).style).toBe('lines');
    expect(fullWriteInit({ skillId: 'oral', items: [], seed: 1, difficulty: 'exam', conditions: {}, options: { style: 'textarea' } }).style).toBe('textarea');
  });

  it('빈 줄은 답안 줄로 세지 않는다', () => {
    expect(answerLines({ style: 'lines', lines: ['  ', 'a', ''], text: '' })).toEqual(['a']);
    expect(answerLines({ style: 'textarea', lines: [], text: 'a\n\n b \n' })).toEqual(['a', 'b']);
  });

  it('경구투약 원문 전체를 큰 입력창에 쓰면 누락 없음', () => {
    const oral = getChecklist('oral');
    const { s, items } = session('oral', { style: 'textarea', text: oral.map((i) => i.originalText).join('\n') });
    const out = fullWriteFinalize(s, items);
    const sum = summarize(out.rows, { orderMatters: true });
    expect(sum.missing).toBe(0);
    expect(sum.orderErrors).toBe(0);
    expect(out.partial).toBe(false);
    expect(out.orderMatters).toBe(true);
    expect(out.gradingModeUsed).toBe(true);
  });

  it('아무것도 쓰지 않으면 전부 누락, 정확도 0(부풀림 없음)', () => {
    const { s, items } = session('oral', { style: 'lines', lines: [''] });
    const out = fullWriteFinalize(s, items);
    const sum = summarize(out.rows, { orderMatters: true });
    expect(out.partial).toBe(true);
    expect(sum.missing).toBe(items.length);
    expect(sum.correct).toBe(0);
    expect(sum.actionAccuracy).toBe(0);
  });

  it('검토 필요 행은 정답으로 세지 않는다', () => {
    // transfusion:3 원문에서 "의료인 2인이 직접"만 지운 답은 엔진 정책상 검토 필요(uncertain)
    const tf = getChecklist('transfusion');
    const lines = tf.map((i) => (i.id === 'transfusion:3' ? i.originalText.replace('의료인 2인이 직접 ', '') : i.originalText));
    const { s, items } = session('transfusion', { style: 'lines', lines });
    const out = fullWriteFinalize(s, items);
    const sum = summarize(out.rows, { orderMatters: true });
    const uncertain = out.rows.filter((r) => r.status === 'uncertain');
    expect(uncertain.map((r) => r.itemId)).toContain('transfusion:3');
    for (const r of uncertain) expect(r.status).not.toBe('correct');
    expect(sum.correct + sum.partial + sum.incorrect + sum.missing).toBe(sum.evaluated);
    expect(sum.correct).toBe(out.rows.filter((r) => r.status === 'correct').length);
    expect(sum.correct).toBeLessThanOrEqual(items.length - uncertain.length);
  });
});
