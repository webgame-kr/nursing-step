import { gradeSkillSequence } from '../../src/engine/grading/sequence-aligner';
import { getChecklist } from '../../src/repositories/database-repository';

/**
 * 전체 수행 순서 채점(§ 순서 정렬).
 * 기대값은 "원문을 그대로 쓰면 그 행은 정답"이라는 전제와 정렬 규칙에서 정한 것이다(엔진 출력을 복사하지 않음).
 */

const ID = getChecklist('id');
const lines = ID.map((i) => i.originalText);
const at = (n: string) => lines[ID.findIndex((i) => i.id === `id:${n}`)]!;
const without = (...ns: string[]) => ID.filter((i) => !ns.includes(i.id.split(':')[1]!)).map((i) => i.originalText);
const item = (r: ReturnType<typeof gradeSkillSequence>, n: string) => r.items.find((i) => i.itemId === `id:${n}`)!;

describe('전체 순서 채점 — 피내주사', () => {
  it('원문 전체를 순서대로 쓰면 모든 행이 순서 맞음·정답', () => {
    const r = gradeSkillSequence('id', lines);
    expect(r.summary.inOrder).toBe(ID.length);
    expect(r.summary.gradeCounts.correct).toBe(ID.length);
    expect(r.summary.extras).toBe(0);
    expect(r.summary.orderAccuracy).toBe(1);
    expect(r.summary.actionAccuracy).toBe(1);
  });

  it('한 행 누락: 그 행만 누락이고 뒤 행은 연쇄 오답이 되지 않는다', () => {
    const r = gradeSkillSequence('id', without('14'));
    expect(item(r, '14').status).toBe('missing');
    expect(r.summary.missing).toBe(1);
    expect(r.summary.inOrder).toBe(ID.length - 1);
    for (const n of ['15', '16', '17', '29']) expect(item(r, n).grade?.status).toBe('correct');
  });

  it('이웃한 두 행 바꿔 쓰기: 둘 다 행동은 인정, 하나만 순서 오류', () => {
    const swapped = [...lines];
    const a = swapped.indexOf(at('23'));
    const b = swapped.indexOf(at('24'));
    [swapped[a], swapped[b]] = [swapped[b]!, swapped[a]!];
    const r = gradeSkillSequence('id', swapped);
    expect(r.summary.missing).toBe(0);
    expect(r.summary.outOfOrder).toBe(1);
    expect(item(r, '23').grade?.status).toBe('correct');
    expect(item(r, '24').grade?.status).toBe('correct');
  });

  it('먼 위치로 옮기기: 옮긴 행만 순서 오류', () => {
    const moved = [at('28'), ...without('28')];
    const r = gradeSkillSequence('id', moved);
    expect(item(r, '28').status).toBe('out_of_order');
    expect(item(r, '28').grade?.status).toBe('correct');
    expect(r.summary.outOfOrder).toBe(1);
    expect(r.summary.missing).toBe(0);
  });

  it('같은 행 두 번 쓰기: 중복으로 표시하고 점수를 두 번 주지 않는다', () => {
    const dup = [...lines];
    dup.splice(dup.indexOf(at('11')) + 1, 0, at('11'));
    const r = gradeSkillSequence('id', dup);
    expect(r.summary.duplicates).toBe(1);
    expect(r.summary.practiceScore).toBe(ID.length * 2);
    expect(r.summary.missing).toBe(0);
  });

  it('한 문장에 두 행동: 각 행에 나눠 인정', () => {
    const merged = without('24', '25');
    merged.splice(lines.indexOf(at('24')), 0, '대상자를 편안하게 해주고 손소독제로 손위생을 시행한다.');
    const r = gradeSkillSequence('id', merged);
    expect(item(r, '24').status).toBe('in_order');
    expect(item(r, '25').status).toBe('in_order');
    expect(item(r, '24').grade?.status).toBe('correct');
    expect(item(r, '25').grade?.status).toBe('correct');
  });

  it('한 행을 두 줄에 나눠 쓰기: 한 행으로 합쳐 정답', () => {
    const split = [...lines];
    const k = split.indexOf(at('15'));
    split.splice(
      k,
      1,
      '적절한 피내주사 부위를 선택하고(전완의 내측면),',
      '대상자의 팔을 침대 바닥면이나 침상 밑 탁자(over-bed table)의 바닥면 위에 바로 펴서 얹은 다음 편안한 자세로 있게 한다.',
    );
    const r = gradeSkillSequence('id', split);
    expect(item(r, '15').segmentIndexes.length).toBeGreaterThanOrEqual(2);
    expect(item(r, '15').grade?.status).toBe('correct');
    expect(r.summary.extras).toBe(0);
  });

  it('모호하게 짧은 답(알코올 솜으로 닦는다)은 여러 행에 정답으로 쓰이지 않는다', () => {
    const r = gradeSkillSequence('id', ['알코올 솜으로 닦는다.']);
    const used = r.items.filter((i) => i.segmentIndexes.length > 0);
    expect(used.length).toBeLessThanOrEqual(1);
    // 바이알 고무마개(4, 7)나 주사 부위(17)를 특정하지 않았으므로 완전 정답이 아니다
    for (const u of used) expect(u.grade?.status).not.toBe('correct');
  });

  it('행동 정확도와 순서 정확도를 따로 낸다', () => {
    const shuffled = [at('29'), ...without('29')];
    const r = gradeSkillSequence('id', shuffled);
    expect(r.summary.actionAccuracy).toBe(1);
    expect(r.summary.orderAccuracy).toBeLessThan(1);
  });
});

describe('전체 순서 채점 — 조건부 항목', () => {
  const ORAL = getChecklist('oral');
  const tabletRows = ORAL.filter((i) => /^oral:3-/.test(i.id));
  const liquidRows = ORAL.filter((i) => /^oral:4-/.test(i.id));

  it('물약 상황이면 알약 행은 해당 없음이며 누락으로 세지 않는다', () => {
    const answer = ORAL.filter((i) => !tabletRows.includes(i)).map((i) => i.originalText);
    const r = gradeSkillSequence('oral', answer, 'strict_semantic', { scenario: { conditions: { oral_form_tablet: false, oral_form_liquid: true } } });
    for (const t of tabletRows) expect(r.items.find((i) => i.itemId === t.id)!.status).toBe('not_applicable');
    expect(r.summary.notApplicableItems).toBe(tabletRows.length);
    expect(r.summary.missing).toBe(0);
    for (const l of liquidRows) expect(r.items.find((i) => i.itemId === l.id)!.grade?.status).toBe('correct');
  });

  it('알약 상황에서 알약 행을 빠뜨리면 누락이다', () => {
    const answer = ORAL.filter((i) => !tabletRows.includes(i) && !liquidRows.includes(i)).map((i) => i.originalText);
    const r = gradeSkillSequence('oral', answer, 'strict_semantic', { scenario: { conditions: { oral_form_tablet: true, oral_form_liquid: false } } });
    expect(r.summary.missing).toBe(tabletRows.length);
    expect(r.summary.notApplicableItems).toBe(liquidRows.length);
  });
});

describe('전체 순서 채점 — 7개 실습 원문 회귀', () => {
  for (const skillId of ['oral', 'im', 'sc-bst', 'sc', 'id', 'iv', 'transfusion']) {
    it(`${skillId}: 원문 전체를 순서대로 쓰면 누락·순서 오류·추가 문장 없이 전부 정답`, () => {
      const rows = getChecklist(skillId);
      const r = gradeSkillSequence(skillId, rows.map((i) => i.originalText));
      expect(r.summary.inOrder).toBe(r.summary.applicableItems);
      expect(r.summary.gradeCounts.correct).toBe(r.summary.applicableItems);
      expect(r.summary.extras + r.summary.duplicates + r.summary.missing).toBe(0);
    });
  }
});
