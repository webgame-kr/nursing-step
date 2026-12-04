import { createSession, recordAttempt, resolveRange } from '../../src/engine/learning';
import { finalizeStepWrite, initStepWrite, stepKey, type StepWriteState } from '../../src/features/modes/step-write/logic';
import { getAllSkills, getChecklist } from '../../src/repositories/database-repository';
import type { ChecklistItem } from '../../src/types';

/** 단계별 자유서술(G) */

function sessionFor(skillId: string, items: ChecklistItem[], difficulty: 'basic' | 'advanced' | 'exam') {
  const state = initStepWrite({ skillId, items, seed: 1, difficulty, conditions: {}, options: {} });
  return createSession<StepWriteState>({ skillId, mode: 'step_write', range: { kind: 'all' }, selectedItemIds: items.map((i) => i.id), difficulty, modeState: state });
}

describe('실전(목록 작성, 제출 뒤 전체 순서 채점)', () => {
  it('7개 실습 모두 원문을 순서대로 쓰면 전부 정답·순서 맞음', () => {
    for (const s of getAllSkills()) {
      const items = getChecklist(s.id);
      const ses = sessionFor(s.id, items, 'exam');
      ses.modeState.lines = items.map((i, k) => ({ id: `l${k}`, text: i.originalText }));
      const out = finalizeStepWrite(ses);
      expect(out.orderMatters).toBe(true);
      expect(out.sequence).toBeDefined();
      expect(out.rows.filter((r) => r.status !== 'correct').map((r) => r.itemId), s.id).toEqual([]);
      expect(out.rows.some((r) => r.orderError)).toBe(false);
      expect(out.partial).toBe(false);
    }
  });

  it('범위만 채점: 범위 밖 행은 누락으로 세지 않는다', () => {
    const sel = resolveRange('iv', { kind: 'interval', fromId: 'iv:10', toId: 'iv:20' });
    const ses = sessionFor('iv', sel.items, 'exam');
    ses.modeState.lines = sel.items.map((i, k) => ({ id: `l${k}`, text: i.originalText }));
    const out = finalizeStepWrite(ses);
    expect(out.rows.map((r) => r.itemId)).toEqual(sel.items.map((i) => i.id));
    expect(out.rows.every((r) => r.status === 'correct')).toBe(true);
  });

  it('빈 칸은 빼고 채점하며, 한 행을 빼면 그 행만 누락', () => {
    const items = getChecklist('id');
    const ses = sessionFor('id', items, 'exam');
    ses.modeState.lines = [...items.filter((i) => i.id !== 'id:5').map((i, k) => ({ id: `l${k}`, text: i.originalText })), { id: 'empty', text: '   ' }];
    const out = finalizeStepWrite(ses);
    expect(out.rows.filter((r) => r.status === 'missing').map((r) => r.itemId)).toEqual(['id:5']);
    expect(out.sequence!.summary.extras).toBe(0);
    expect(out.partial).toBe(true);
  });
});

describe('기본·심화(단계마다 확인)', () => {
  it('첫 확인 답으로 채점하고, 확인 안 한 단계는 미응답', () => {
    const items = getChecklist('oral').slice(0, 3);
    let ses = sessionFor('oral', items, 'basic');
    ses = recordAttempt(ses, stepKey(items[0]!.id), items[0]!.id, items[0]!.originalText, true);
    // 두 번째: 틀린 답 → 다시 원문으로 고침
    ses = recordAttempt(ses, stepKey(items[1]!.id), items[1]!.id, '손을 씻는다', false);
    ses = recordAttempt(ses, stepKey(items[1]!.id), items[1]!.id, items[1]!.originalText, true);
    const out = finalizeStepWrite(ses);
    expect(out.orderMatters).toBe(false);
    expect(out.rows[0]!.status).toBe('correct');
    expect(out.rows[0]!.firstAttemptCorrect).toBe(true);
    expect(out.rows[1]!.status).not.toBe('correct');
    expect(out.rows[1]!.firstAttemptCorrect).toBe(false);
    expect(out.rows[2]!.status).toBe('unanswered');
    expect(out.partial).toBe(true);
    expect(ses.attemptHistory).toHaveLength(3);
  });
});
