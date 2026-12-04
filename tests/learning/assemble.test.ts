import { actionKeyOf, buildCardGroups, createSession, placeCard, rowsFromSequence, summarize } from '../../src/engine/learning';
import { getChecklist } from '../../src/repositories/database-repository';
import {
  applyPlaced,
  assembleFinalize,
  assembleInit,
  groupsOf,
  positionChecks,
  redoState,
  resetState,
  undoState,
  type AssembleState,
} from '../../src/features/modes/assemble/logic';

/** 전체 순서 조립(D). 기대값은 원문 순서(order)에서 정한다. */

const ID = getChecklist('id');
const SEED = 1234;

function session(placed: string[], items = ID, difficulty: 'basic' | 'exam' = 'basic') {
  const base = createSession<AssembleState>({
    skillId: 'id',
    mode: 'assemble',
    range: { kind: 'all' },
    selectedItemIds: items.map((i) => i.id),
    difficulty,
    seed: SEED,
    modeState: assembleInit({ skillId: 'id', items, seed: SEED, difficulty, conditions: {}, options: {} }),
  });
  return { ...base, modeState: { ...base.modeState, placed } };
}

const correctKeys = () => ID.map(actionKeyOf);

describe('조립 카드 묶음', () => {
  it('같은 문구 행동은 카드 한 장 + 개수로 묶인다', () => {
    const groups = buildCardGroups(ID, SEED);
    const wash = groups.find((g) => g.text === '물과 비누로 손을 씻는다.')!;
    expect(wash.itemIds).toEqual(['id:1', 'id:27']);
    const rub = groups.find((g) => g.itemIds.includes('id:12'))!;
    expect(rub.itemIds).toEqual(expect.arrayContaining(['id:12', 'id:16']));
    expect(groups.reduce((n, g) => n + g.itemIds.length, 0)).toBe(ID.length);
    expect(groups.length).toBeLessThan(ID.length);
  });

  it('같은 시드면 같은 카드 순서(새로고침 복원)', () => {
    expect(buildCardGroups(ID, SEED).map((g) => g.actionKey)).toEqual(groupsOf(ID, SEED).map((g) => g.actionKey));
    expect(assembleInit({ skillId: 'id', items: ID, seed: SEED, difficulty: 'basic', conditions: {}, options: {} }).deckOrder).toEqual(
      buildCardGroups(ID, SEED).map((g) => g.actionKey),
    );
  });

  it('남은 개수를 다 쓰면 더 놓을 수 없다', () => {
    const groups = buildCardGroups(ID, SEED);
    const wash = groups.find((g) => g.itemIds.includes('id:1'))!.actionKey;
    let placed = placeCard(groups, [], wash);
    placed = placeCard(groups, placed, wash);
    expect(placed).toEqual([wash, wash]);
    expect(placeCard(groups, placed, wash)).toEqual([wash, wash]);
  });
});

describe('조작 기록', () => {
  it('실행 취소·다시 실행·처음부터', () => {
    let s = session([]).modeState;
    const [a, b] = correctKeys();
    s = applyPlaced(s, [a!]);
    s = applyPlaced(s, [a!, b!]);
    expect(s.placed).toEqual([a, b]);
    s = undoState(s);
    expect(s.placed).toEqual([a]);
    s = redoState(s);
    expect(s.placed).toEqual([a, b]);
    s = resetState(s);
    expect(s.placed).toEqual([]);
    s = undoState(s);
    expect(s.placed).toEqual([a, b]);
  });

  it('같은 순서를 다시 넣으면 기록이 늘지 않는다', () => {
    const s = applyPlaced(session([]).modeState, []);
    expect(s.past).toHaveLength(0);
  });
});

describe('조립 채점(전체 순서 채점 엔진)', () => {
  it('원문 순서대로 놓으면 모든 행 정답, 순서 오류 없음', () => {
    const out = assembleFinalize(session(correctKeys()), ID);
    expect(out.orderMatters).toBe(true);
    expect(out.partial).toBe(false);
    const s = summarize(out.rows, { orderMatters: true });
    expect(s.correct).toBe(ID.length);
    expect(s.orderErrors).toBe(0);
    expect(s.missing).toBe(0);
    expect(out.rows.map((r) => r.itemId)).toEqual(ID.map((i) => i.id));
  });

  it('같은 문구 손위생 카드는 어느 항목 것이든 순서 오류가 되지 않는다', () => {
    // 같은 행동 키로 저장되므로 id:1 자리와 id:27 자리에 놓은 카드는 구분되지 않는다
    const out = assembleFinalize(session(correctKeys()), ID);
    for (const id of ['id:1', 'id:27', 'id:12', 'id:16']) {
      const row = out.rows.find((r) => r.itemId === id)!;
      expect(row.orderError).toBe(false);
      expect(row.status).toBe('correct');
    }
    expect(out.sequence!.items.every((i) => i.status === 'in_order')).toBe(true);
  });

  it('이웃한 두 카드를 바꾸면 순서 오류가 생긴다', () => {
    const keys = correctKeys();
    const k = ID.findIndex((i) => i.id === 'id:5');
    [keys[k], keys[k + 1]] = [keys[k + 1]!, keys[k]!];
    const out = assembleFinalize(session(keys), ID);
    expect(summarize(out.rows, { orderMatters: true }).orderErrors).toBeGreaterThan(0);
  });

  it('중간 확인은 자리별로 행동 키를 비교한다', () => {
    const keys = correctKeys();
    expect(positionChecks(ID, keys).every(Boolean)).toBe(true);
    const swapped = [keys[1]!, keys[0]!, ...keys.slice(2)];
    expect(positionChecks(ID, swapped).slice(0, 3)).toEqual([false, false, true]);
  });

  it('하나도 놓지 않고 제출하면 전부 누락, 점수 부풀림 없음', () => {
    const out = assembleFinalize(session([]), ID);
    expect(out.partial).toBe(true);
    const s = summarize(out.rows, { orderMatters: true });
    expect(s.missing).toBe(ID.length);
    expect(s.correct).toBe(0);
    expect(s.actionAccuracy).toBe(0);
  });

  it('범위만 채점: 고른 범위 밖 행은 결과에 없다', () => {
    const part = ID.slice(10, 16);
    const keys = part.map(actionKeyOf);
    const out = assembleFinalize(session(keys, part), part);
    expect(out.rows.map((r) => r.itemId)).toEqual(part.map((i) => i.id));
    expect(summarize(out.rows, { orderMatters: true }).missing).toBe(0);
    expect(rowsFromSequence(out.sequence!)).toHaveLength(part.length);
  });
});
