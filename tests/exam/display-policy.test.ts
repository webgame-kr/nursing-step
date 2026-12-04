import { describe, expect, it } from 'vitest';
import { displayTextFor, examDisplayOfEmrRow } from '../../src/components/checklist/display-policy';
import { getAllSkills, getChecklist, getEMRDefinition } from '../../src/repositories/database-repository';

describe('종합시험 체크리스트 단계: EMR 정답 간접 노출 방지(§37)', () => {
  const rows = getAllSkills().flatMap((s) =>
    getChecklist(s.id)
      .filter((i) => i.type === 'emr_record')
      .map((i) => ({ skillId: s.id, item: i })),
  );
  it('7개 실습 모두 EMR 기록 행이 있다', () => {
    expect(rows.length).toBe(7);
  });
  it.each(rows.map((r) => [r.item.id, r] as const))('%s: 시험용 표시 문장에 기록 항목이 하나도 없다', (_id, { skillId, item }) => {
    const shown = displayTextFor(item.originalText, 'exam_hide_emr_fields');
    expect(shown).not.toBe(item.originalText);
    for (const field of getEMRDefinition(skillId).fields) expect(shown).not.toContain(field);
    expect(shown).toContain('기록한다');
  });
  it('원문 학습(full)은 원문 그대로, 다른 행은 정책과 무관하게 그대로', () => {
    const r = rows[0]!.item;
    expect(displayTextFor(r.originalText, 'full')).toBe(r.originalText);
    const other = getChecklist('im').find((i) => i.type !== 'emr_record')!;
    expect(displayTextFor(other.originalText, 'exam_hide_emr_fields')).toBe(other.originalText);
  });
  it('표시용 문장만 만들고 원본 데이터는 바꾸지 않는다', () => {
    const before = getChecklist('im')
      .map((i) => i.originalText)
      .join('\n');
    examDisplayOfEmrRow(rows[0]!.item.originalText);
    expect(
      getChecklist('im')
        .map((i) => i.originalText)
        .join('\n'),
    ).toBe(before);
  });
});
