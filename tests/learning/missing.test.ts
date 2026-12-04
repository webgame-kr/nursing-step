import {
  actionKeyOf,
  availableMissingTypes,
  createSession,
  generateMissingQuestions,
  isConditionalItem,
  isGapPositionCorrect,
  recordAttempt,
  resolveRange,
  type MissingQuestion,
} from '../../src/engine/learning';
import { contentKey, finalizeMissing, initMissing, positionKey, type MissingState } from '../../src/features/modes/missing/logic';
import { getAllSkills, getChecklist, getChecklistItem } from '../../src/repositories/database-repository';
import type { ChecklistItem } from '../../src/types';

/** 누락 항목 찾기(F) */

const TYPES = ['one', 'two', 'hand_hygiene', 'patient_id', 'prep', 'closing'] as const;

function sessionFor(skillId: string, items: ChecklistItem[], difficulty: 'basic' | 'advanced', options: Record<string, string | number>) {
  const state = initMissing({ skillId, items, seed: 9, difficulty, conditions: {}, options });
  return createSession<MissingState>({ skillId, mode: 'missing', range: { kind: 'all' }, selectedItemIds: items.map((i) => i.id), difficulty, modeState: state, seed: 9 });
}

describe('빠지는 항목', () => {
  it('조건부 항목(경구 알약·물약 분기, 수혈 2-1)은 빠지는 후보가 아니다', () => {
    for (const s of getAllSkills()) {
      const items = getChecklist(s.id);
      for (const t of availableMissingTypes(items)) {
        for (let seed = 0; seed < 5; seed++) {
          for (const q of generateMissingQuestions(items, t, 5, seed)) {
            for (const b of q.blanks) {
              const item = getChecklistItem(b.itemId)!;
              expect(isConditionalItem(item), b.itemId).toBe(false);
              expect(b.itemId).not.toMatch(/^oral:(3|4)-/);
              expect(b.itemId).not.toBe('transfusion:2-1');
            }
          }
        }
      }
    }
  });

  it('보이는 행은 원본 순서이고, 빠진 자리 인덱스가 원래 위치와 맞으며, 정답 자리는 위치 판정에서 정답', () => {
    const items = getChecklist('iv');
    for (const t of TYPES) {
      for (const q of generateMissingQuestions(items, t, 3, 4)) {
        const orders = q.shownIds.map((id) => getChecklistItem(id)!.order);
        expect([...orders].sort((a, b) => a - b)).toEqual(orders);
        expect(q.shownIds.length + q.blanks.length).toBe(items.length);
        for (const b of q.blanks) {
          const o = getChecklistItem(b.itemId)!.order;
          expect(orders.filter((x) => x < o).length).toBe(b.gapIndex);
          expect(isGapPositionCorrect(q, b, b.gapIndex, getChecklistItem)).toBe(true);
          // 보기에 정답 행동이 들어 있고 같은 행동이 두 번 나오지 않는다
          const keys = b.options.map((op) => op.actionKey);
          expect(keys).toContain(actionKeyOf(getChecklistItem(b.itemId)!));
          expect(new Set(keys).size).toBe(keys.length);
        }
        if (t === 'two') expect(q.blanks).toHaveLength(2);
      }
    }
  });

  it('범위가 너무 작으면 문제 유형이 없다', () => {
    expect(availableMissingTypes(getChecklist('iv').slice(0, 2))).toEqual([]);
  });
});

describe('위치 판정', () => {
  it('같은 행동(손소독제 손위생)이 붙어 있으면 앞뒤 어느 자리여도 정답, 먼 자리는 오답', () => {
    // 경구투약 5, 6(손소독제), 16(손소독제), 17 — 떨어진 범위를 골라 같은 행동을 붙여 놓는다
    const sel = resolveRange('oral', { kind: 'manual', itemIds: ['oral:5', 'oral:6', 'oral:16', 'oral:17'] });
    expect(sel.contiguous).toBe(false);
    expect(actionKeyOf(getChecklistItem('oral:6')!)).toBe(actionKeyOf(getChecklistItem('oral:16')!));
    const q: MissingQuestion = {
      key: 'manual',
      type: 'hand_hygiene',
      shownIds: ['oral:5', 'oral:16', 'oral:17'],
      blanks: [{ itemId: 'oral:6', gapIndex: 1, options: [] }],
    };
    const b = q.blanks[0]!;
    expect(isGapPositionCorrect(q, b, 1, getChecklistItem)).toBe(true);
    expect(isGapPositionCorrect(q, b, 2, getChecklistItem)).toBe(true);
    expect(isGapPositionCorrect(q, b, 0, getChecklistItem)).toBe(false);
    expect(isGapPositionCorrect(q, b, 3, getChecklistItem)).toBe(false);
  });
});

describe('결과(첫 시도 기준)', () => {
  it('보기: 내용·위치 맞음 → 정답, 내용 맞고 위치 틀림 → 부분 정답 + 순서 오류', () => {
    const items = getChecklist('iv');
    let ses = sessionFor('iv', items, 'advanced', { type: 'one', style: 'choice', count: 2 });
    const [q1, q2] = ses.modeState.questions;
    const b1 = q1!.blanks[0]!;
    const b2 = q2!.blanks[0]!;
    const right = (b: typeof b1) => getChecklistItem(b.itemId)!.originalText;
    ses = recordAttempt(ses, contentKey(q1!, b1), b1.itemId, b1.options.find((o) => o.itemId === b1.itemId)!.text, true);
    ses = recordAttempt(ses, positionKey(q1!, b1), b1.itemId, String(b1.gapIndex), true);
    ses = recordAttempt(ses, contentKey(q2!, b2), b2.itemId, right(b2), true);
    const wrongGap = b2.gapIndex === 0 ? q2!.shownIds.length : 0;
    ses = recordAttempt(ses, positionKey(q2!, b2), b2.itemId, String(wrongGap), isGapPositionCorrect(q2!, b2, wrongGap, getChecklistItem));
    const rows = finalizeMissing(ses).rows;
    const r1 = rows.find((r) => r.key === contentKey(q1!, b1))!;
    const r2 = rows.find((r) => r.key === contentKey(q2!, b2))!;
    expect(r1.status).toBe('correct');
    expect(r1.firstAttemptCorrect).toBe(true);
    expect(r2.status).toBe('partial');
    expect(r2.orderError).toBe(true);
    expect(r2.firstAttemptCorrect).toBe(false);
  });

  it('틀린 보기를 고른 뒤 다시 맞혀도 결과는 첫 시도(오답)', () => {
    const items = getChecklist('id');
    let ses = sessionFor('id', items, 'basic', { type: 'one', style: 'choice', count: 1 });
    const q = ses.modeState.questions[0]!;
    const b = q.blanks[0]!;
    const wrong = b.options.find((o) => o.itemId !== b.itemId)!;
    ses = recordAttempt(ses, contentKey(q, b), b.itemId, wrong.text, false);
    ses = recordAttempt(ses, contentKey(q, b), b.itemId, getChecklistItem(b.itemId)!.originalText, true);
    const row = finalizeMissing(ses).rows[0]!;
    expect(row.status).toBe('incorrect');
    expect(row.firstAttemptCorrect).toBe(false);
    expect(ses.attemptHistory).toHaveLength(2);
  });

  it('직접 쓰기: 채점 엔진으로 판정(원문 → 정답, 빈 답 → 미응답)', () => {
    const items = getChecklist('sc');
    let ses = sessionFor('sc', items, 'basic', { type: 'one', style: 'text', count: 2 });
    const [q1] = ses.modeState.questions;
    const b1 = q1!.blanks[0]!;
    ses = recordAttempt(ses, contentKey(q1!, b1), b1.itemId, getChecklistItem(b1.itemId)!.originalText, true);
    const out = finalizeMissing(ses);
    expect(out.rows[0]!.status).toBe('correct');
    expect(out.rows[0]!.judgedBy).toBe('auto');
    expect(out.rows[1]!.status).toBe('unanswered');
    expect(out.partial).toBe(true);
    expect(out.gradingModeUsed).toBe(true);
  });
});
