import { describe, expect, it } from 'vitest';
import { gradeSkillSequence, type SequenceResult } from '../../src/engine/grading';
import { getAllSkills, getChecklist } from '../../src/repositories/database-repository';

/**
 * STEP 9 §29 실습 순서 엔진 최종 검증 — 7개 실습 전체.
 * 답안은 원문 행을 빼고·바꾸고·더해서 만든다. 기대값은 원문 순서로 정했다(엔진 출력 복사 아님).
 * 엔진이 못 하는 경우는 기대값을 바꾸지 않고 it.fails로 남긴다(docs/GRADING_VALIDATION_REPORT.md).
 */

const notInOrder = (r: SequenceResult) => r.items.filter((i) => i.status !== 'in_order').map((i) => `${i.itemId}:${i.status}`);

for (const skill of getAllSkills()) {
  const rows = getChecklist(skill.id);
  const t = rows.map((r) => r.originalText);
  const mid = Math.floor(t.length / 2);
  const grade = (lines: string[], ctx = {}) => gradeSkillSequence(skill.id, lines, 'strict_semantic', ctx);

  describe(`순서 엔진 — ${skill.id} (${rows.length}행)`, () => {
    it('원문 전체를 순서대로 → 모든 행 순서대로, 누락·중복·추가 없음', () => {
      const r = grade(t);
      expect(r.summary.inOrder).toBe(rows.length);
      expect(r.summary.missing + r.summary.outOfOrder + r.summary.duplicates + r.summary.extras).toBe(0);
    });

    it('첫 행 누락 → 그 행만 누락', () => {
      expect(notInOrder(grade(t.slice(1)))).toEqual([`${rows[0]!.id}:missing`]);
    });

    it('마지막 행 누락 → 그 행만 누락', () => {
      expect(notInOrder(grade(t.slice(0, -1)))).toEqual([`${rows[rows.length - 1]!.id}:missing`]);
    });

    // sc-bst:19(약물을 주사기에 준비)를 빼면 다음 행 앞부분 "준비한 물품을 가지고"가 19행에 붙어 누락이 숨는다(알려진 한계).
    const midCase = skill.id === 'sc-bst' ? it.fails : it;
    midCase(`중간 행(${rows[mid]!.id}) 누락 → 그 행만 누락, 뒤 행이 연쇄로 틀리지 않음`, () => {
      const r = grade(t.filter((_, i) => i !== mid));
      expect(notInOrder(r)).toEqual([`${rows[mid]!.id}:missing`]);
      expect(r.summary.inOrder).toBe(rows.length - 1);
    });

    it('반복 손위생 하나 누락 → 그 손위생 행만 누락(다른 손위생 행이 대신 비지 않음)', () => {
      const hh = rows.map((r, i) => ({ r, i })).filter(({ r }) => /^hand_hygiene/.test(r.type ?? ''));
      expect(hh.length).toBeGreaterThanOrEqual(2);
      const k = hh[1]!.i;
      expect(notInOrder(grade(t.filter((_, i) => i !== k)))).toEqual([`${rows[k]!.id}:missing`]);
    });

    it('같은 행을 한 번 더 쓰면 중복·추가로만 표시되고, 행 판정은 그대로', () => {
      const r = grade([...t.slice(0, mid + 1), t[mid]!, ...t.slice(mid + 1)]);
      expect(r.summary.inOrder).toBe(rows.length);
      expect(r.summary.duplicates + r.summary.extras).toBeGreaterThanOrEqual(1);
    });

    // sc-bst:19·20을 바꾸면 "준비한 물품을 가지고"가 19행에 붙어 순서 오류가 중복으로만 보인다(알려진 한계).
    const swapCase = skill.id === 'sc-bst' ? it.fails : it;
    swapCase('이웃한 두 행을 바꾸면 순서 오류는 1~2행, 누락은 없음', () => {
      const sw = [...t];
      [sw[mid], sw[mid + 1]] = [sw[mid + 1]!, sw[mid]!];
      const r = grade(sw);
      expect(r.summary.outOfOrder).toBeGreaterThanOrEqual(1);
      expect(r.summary.outOfOrder).toBeLessThanOrEqual(2);
      expect(r.summary.missing).toBe(0);
    });

    // sc:3(약물 준비)과 sc:18(물품 정리)을 바꾸면 18행 문장이 3행 자리에 붙고 18행이 누락으로 나온다(알려진 한계).
    const distCase = skill.id === 'sc' ? it.fails : it;
    distCase('멀리 떨어진 두 행을 바꾸면 순서 오류로 잡히고 누락은 없음', () => {
      const ds = [...t];
      const a = 2;
      const b = t.length - 3;
      [ds[a], ds[b]] = [ds[b]!, ds[a]!];
      const r = grade(ds);
      expect(r.summary.outOfOrder).toBeGreaterThanOrEqual(1);
      expect(r.summary.missing).toBe(0);
      expect(r.summary.inOrder).toBeGreaterThanOrEqual(rows.length - 2);
    });

    it('관계없는 행동을 끼워 넣으면 추가로 표시되고 모든 행은 순서대로', () => {
      const r = grade([...t.slice(0, mid), '창문을 열고 환기를 시킨다', ...t.slice(mid)]);
      expect(r.summary.extras).toBeGreaterThanOrEqual(1);
      expect(r.summary.inOrder).toBe(rows.length);
    });

    it('한 문장에 두 행동(첫 두 행을 "~고"로 이음) → 두 행 모두 순서대로', () => {
      const joined = [t[0]!.replace(/다\.?\s*$/, '고') + ' ' + t[1]!, ...t.slice(2)];
      expect(notInOrder(grade(joined))).toEqual([]);
    });

    it('긴 한 행을 두 줄에 나눠 써도 그 행은 순서대로(다른 행 오답 없음)', () => {
      let li = 0;
      t.forEach((x, i) => {
        if (x.length > t[li]!.length) li = i;
      });
      const txt = t[li]!;
      const cut = txt.indexOf(',') > 0 ? txt.indexOf(',') + 1 : Math.floor(txt.length / 2);
      const r = grade([...t.slice(0, li), txt.slice(0, cut), txt.slice(cut), ...t.slice(li + 1)]);
      expect(notInOrder(r)).toEqual([]);
    });
  });
}

describe('조건부 행동 제외', () => {
  it('경구투약 알약 상황: 물약 행 7개는 해당 없음이고 누락으로 세지 않는다', () => {
    const rows = getChecklist('oral');
    const tablet = rows.filter((r) => !r.id.startsWith('oral:4-')).map((r) => r.originalText);
    const r = gradeSkillSequence('oral', tablet, 'strict_semantic', { scenario: { conditions: { oral_form_tablet: true } } });
    expect(r.summary.notApplicableItems).toBe(7);
    expect(r.summary.missing).toBe(0);
    expect(r.items.filter((i) => i.status === 'not_applicable').every((i) => i.itemId.startsWith('oral:4-'))).toBe(true);
  });
});
