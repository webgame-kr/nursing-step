import { describe, expect, it } from 'vitest';
import { getChecklist, getChecklistItem } from '../../src/repositories/database-repository';
import {
  actionKeyOf,
  buildActionBoard,
  buildNextChoiceQuestion,
  createRng,
  distractorCandidates,
  resolveRange,
  rowFromChoice,
  rowFromSelfRating,
  rowsFromSequence,
  summarize,
  type ResultRow,
} from '../../src/engine/learning';
import { gradeChecklistAnswer, gradeSkillSequence } from '../../src/engine/grading';
import { handHygieneKindOf } from '../../src/domain/checklist/numbering';

const SKILLS = ['oral', 'im', 'sc-bst', 'sc', 'id', 'iv', 'transfusion'];

describe('범위 선택(range-selector)', () => {
  it('번호 구간은 order 기준이며 하위 번호를 순서대로 포함한다(사전식 정렬 아님)', () => {
    const r = resolveRange('oral', { kind: 'interval', fromId: 'oral:2', toId: 'oral:5' });
    expect(r.items.map((i) => i.number)).toEqual(['2', '3-1', '3-2', '3-3', '3-4', '4-1', '4-2', '4-3', '4-4', '4-5', '4-6', '4-7', '5']);
    expect(r.contiguous).toBe(true);
  });
  it('구간 끝을 거꾸로 골라도 원본 순서', () => {
    const r = resolveRange('iv', { kind: 'interval', fromId: 'iv:12', toId: 'iv:10' });
    expect(r.items.map((i) => i.id)).toEqual(['iv:10', 'iv:11', 'iv:12']);
  });
  it('떨어진 직접 선택은 contiguous=false와 끊긴 위치를 준다', () => {
    const r = resolveRange('iv', { kind: 'manual', itemIds: ['iv:9', 'iv:3', 'iv:4'] });
    expect(r.items.map((i) => i.id)).toEqual(['iv:3', 'iv:4', 'iv:9']);
    expect(r.contiguous).toBe(false);
    expect(r.gapsBefore).toEqual([2]);
  });
  it('손위생 범위는 손위생 항목을 하나도 합치지 않고 모두 준다', () => {
    for (const s of SKILLS) {
      const r = resolveRange(s, { kind: 'hand_hygiene' });
      expect(r.items.length).toBe(getChecklist(s).filter((i) => handHygieneKindOf(i)).length);
      expect(r.items.length).toBeGreaterThan(0);
    }
  });
  it('분기 범위(경구투약 알약 3-1~3-4, 물약 4-1~4-7)', () => {
    expect(resolveRange('oral', { kind: 'branch', branchGroup: 'oral-tablet' }).items.map((i) => i.number)).toEqual(['3-1', '3-2', '3-3', '3-4']);
    expect(resolveRange('oral', { kind: 'branch', branchGroup: 'oral-liquid' }).items).toHaveLength(7);
  });
  it('조건부 항목에 경구 분기와 수혈 2-1이 들어간다', () => {
    expect(resolveRange('transfusion', { kind: 'conditional' }).items.map((i) => i.id)).toContain('transfusion:2-1');
    expect(resolveRange('oral', { kind: 'conditional' }).items.map((i) => i.id)).toContain('oral:3-1');
  });
  it('별표·이전 오답 범위는 넘겨준 집합만', () => {
    const r = resolveRange('id', { kind: 'starred' }, { starred: new Set(['id:5', 'iv:1']) });
    expect(r.items.map((i) => i.id)).toEqual(['id:5']);
    expect(resolveRange('id', { kind: 'wrong' }, { wrong: new Set() }).items).toHaveLength(0);
  });
  it('영역 범위(피하주사 간이 혈당 원문 section, 정맥주사 영역 주석)', () => {
    const sec = resolveRange('sc-bst', { kind: 'section', key: 'section:간이 혈당측정 검사' });
    expect(sec.items.length).toBeGreaterThan(0);
    expect(sec.items.every((i) => i.section === '간이 혈당측정 검사')).toBe(true);
    expect(resolveRange('iv', { kind: 'section', key: 'area:venipuncture' }).items).toHaveLength(9);
  });
  it('다른 실습 항목으로 구간을 만들 수 없다', () => {
    expect(resolveRange('id', { kind: 'interval', fromId: 'iv:1', toId: 'iv:3' }).items).toHaveLength(0);
  });
});

describe('다음 행동 보기(distractor-generator)', () => {
  it('보기는 같은 실습의 실제 원문만, 정답 하나, 같은 행동 보기 중복 없음', () => {
    for (const s of SKILLS) {
      const items = getChecklist(s);
      for (const target of items) {
        const q = buildNextChoiceQuestion(target, 6, 7);
        const keys = q.options.map((o) => o.actionKey);
        expect(new Set(keys).size).toBe(keys.length);
        expect(q.options.filter((o) => o.actionKey === actionKeyOf(target))).toHaveLength(1);
        expect(q.options[q.correctIndex]!.itemId).toBe(target.id);
        for (const o of q.options) {
          const src = getChecklistItem(o.itemId)!;
          expect(src.id.startsWith(`${s}:`)).toBe(true);
          expect(o.text).toBe(src.originalText);
          expect(o.text).not.toMatch(/^\s*\d+(-\d+)?\.\s/); // 번호를 붙이지 않음
        }
      }
    }
  });
  it('채점 엔진이 정답 행의 답으로 인정하는 문장은 오답 보기로 쓰지 않는다', () => {
    for (const target of getChecklist('transfusion')) {
      for (const c of distractorCandidates(target)) {
        const g = gradeChecklistAnswer(target.id, c.item.originalText, 'concept');
        expect(['correct', 'partial']).not.toContain(g.status);
      }
    }
  });
  it('반복 손위생: 정답이 손소독제 손위생이면 다른 손소독제 손위생 행은 보기에 없다', () => {
    const target = getChecklistItem('iv:18')!;
    const q = buildNextChoiceQuestion(target, 6, 3);
    const rubs = q.options.filter((o) => handHygieneKindOf(getChecklistItem(o.itemId)!) === 'rub');
    expect(rubs).toHaveLength(1);
  });
  it('정답 위치가 시드에 따라 바뀐다(고정 위치 아님)', () => {
    const target = getChecklistItem('iv:20')!;
    const positions = new Set(Array.from({ length: 30 }, (_, k) => buildNextChoiceQuestion(target, 4, k).correctIndex));
    expect(positions.size).toBeGreaterThan(1);
  });
  it('같은 시드면 같은 보기(새로고침 복원)', () => {
    const t = getChecklistItem('im:12')!;
    expect(buildNextChoiceQuestion(t, 4, 99)).toEqual(buildNextChoiceQuestion(t, 4, 99));
  });
  it('서로 다른 행동이 모자라면 보기 수를 줄이고 이유를 준다', () => {
    const t = getChecklistItem('oral:1')!;
    const q = buildNextChoiceQuestion(t, 50, 1);
    expect(q.options.length).toBeLessThan(50);
    expect(q.reducedReason).not.toBeNull();
  });
  it('실전 행동 보드: 같은 행동은 한 번만, 반복 행 수는 itemIds로 보존', () => {
    const items = getChecklist('id');
    const board = buildActionBoard(items, 5);
    expect(board.reduce((n, b) => n + b.itemIds.length, 0)).toBe(items.length);
    expect(new Set(board.map((b) => b.text)).size).toBe(board.length);
    const wash = board.find((b) => b.actionKey === 'hh:wash')!;
    expect(wash.itemIds.length).toBeGreaterThanOrEqual(2);
  });
  it('실전 보드에서 반복 행동을 반복 선택하면 반복 행이 모두 채점된다(누락 없음)', () => {
    const items = getChecklist('id');
    const seq = gradeSkillSequence('id', items.map((i) => i.originalText));
    expect(seq.summary.missing).toBe(0);
    const hh = seq.items.filter((r) => handHygieneKindOf(getChecklistItem(r.itemId)!));
    expect(hh.every((r) => r.status === 'in_order')).toBe(true);
  });
  it('반복 행동 하나를 빼고 쓰면 그 반복 행이 누락으로 잡힌다', () => {
    const items = getChecklist('id');
    const lastWash = [...items].reverse().find((i) => handHygieneKindOf(i) === 'wash')!;
    const seq = gradeSkillSequence('id', items.filter((i) => i.id !== lastWash.id).map((i) => i.originalText));
    expect(seq.summary.missing).toBe(1);
  });
});

describe('범위 채점(gradeSkillSequence itemIds)', () => {
  it('범위 밖 행은 누락으로 세지 않는다', () => {
    const ids = ['iv:10', 'iv:11', 'iv:12'];
    const seq = gradeSkillSequence('iv', ids.map((id) => getChecklistItem(id)!.originalText), 'strict_semantic', {}, { itemIds: ids });
    expect(seq.items).toHaveLength(3);
    expect(seq.summary.missing).toBe(0);
    expect(seq.items.every((r) => r.status === 'in_order' && r.grade?.status === 'correct')).toBe(true);
  });
  it('범위 안 손위생 답이 범위 밖 같은 문구 행에 붙지 않는다', () => {
    const ids = ['iv:18', 'iv:19'];
    const seq = gradeSkillSequence('iv', ids.map((id) => getChecklistItem(id)!.originalText), 'strict_semantic', {}, { itemIds: ids });
    expect(seq.items.map((r) => r.status)).toEqual(['in_order', 'in_order']);
  });
});

describe('결과 요약(result-builder)', () => {
  const row = (status: ResultRow['status'], extra: Partial<ResultRow> = {}): ResultRow => ({ ...rowFromChoice('k', 'id:1', 'x', status === 'correct'), status, ...extra });
  it('검토 필요·미채점·해당 없음은 정답으로 세지 않고 평가 행에서 뺀다', () => {
    const s = summarize([row('correct'), row('uncertain'), row('ungraded'), row('not_applicable'), row('incorrect')]);
    expect(s.evaluated).toBe(2);
    expect(s.correct).toBe(1);
    expect(s.actionAccuracy).toBe(0.5);
    expect(s.review).toBe(1);
  });
  it('평가 행이 없으면 정확도는 null(0%나 100%로 꾸미지 않음)', () => {
    expect(summarize([row('uncertain')]).actionAccuracy).toBeNull();
  });
  it('자기평가 행은 점수에 들어가지 않는다', () => {
    const s = summarize([rowFromSelfRating('id:1', 'remembered'), rowFromSelfRating('id:2', 'forgot')]);
    expect(s.evaluated).toBe(0);
    expect(s.practiceScore).toBeNull();
  });
  it('전체 순서 결과 → 행별 위치·순서 오류·누락', () => {
    const items = getChecklist('id');
    const lines = items.map((i) => i.originalText);
    [lines[3], lines[4]] = [lines[4]!, lines[3]!];
    lines.splice(10, 1);
    const rows = rowsFromSequence(gradeSkillSequence('id', lines));
    expect(rows.filter((r) => r.status === 'missing')).toHaveLength(1);
    expect(rows.some((r) => r.orderError)).toBe(true);
    expect(rows.find((r) => r.itemId === items[0]!.id)!.userPosition).toBe(1);
    const s = summarize(rows, { orderMatters: true });
    expect(s.orderAccuracy).not.toBeNull();
    expect(s.orderAccuracy!).toBeLessThan(1);
    expect(s.missing).toBe(1);
  });
});

describe('시드 난수', () => {
  it('같은 시드 같은 수열', () => {
    const a = createRng(1);
    const b = createRng(1);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});
