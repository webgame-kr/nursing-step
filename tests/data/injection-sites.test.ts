import { describe, expect, it } from 'vitest';
import { parseHash } from '../../src/app/useHashRoute';
import {
  getChecklistItem,
  getInjectionSiteGuide,
  getSkillById,
  getValidationReport,
  getWrittenTopicById,
} from '../../src/repositories/database-repository';

const guide = getInjectionSiteGuide();

describe('주사부위 정리(annotations/injection-sites.json)', () => {
  it('주사 실습 5개(근육·피하 2·피내·정맥)를 다룬다', () => {
    expect(guide.skills.map((s) => s.skillId)).toEqual(['im', 'sc-bst', 'sc', 'id', 'iv']);
    expect(guide.noSiteSkillIds).toEqual(['oral', 'transfusion']);
  });

  for (const s of guide.skills) {
    describe(s.skillId, () => {
      it('실습이 있고, 행 ID는 모두 그 실습의 체크리스트 행이다', () => {
        expect(getSkillById(s.skillId)).toBeDefined();
        for (const id of s.itemIds) expect(getChecklistItem(id)?.id, id).toBe(id);
        for (const id of s.itemIds) expect(id.startsWith(`${s.skillId}:`), id).toBe(true);
      });

      it('요약 칸의 인용은 그 행 원문에 그대로 있고, 인용한 행은 화면 목록에도 있다', () => {
        for (const [key, q] of Object.entries(s.summary)) {
          const item = getChecklistItem(q.itemId);
          expect(item, `${key} ${q.itemId}`).toBeDefined();
          expect(item!.originalText).toContain(q.quote);
          expect(s.itemIds).toContain(q.itemId);
        }
      });

      it('수기 주제가 있다', () => {
        for (const id of s.writtenTopicIds) expect(getWrittenTopicById(id), id).toBeDefined();
      });
    });
  }

  it('수혈반응 보류 주제는 넣지 않는다', () => {
    const all = guide.skills.flatMap((s) => s.writtenTopicIds);
    expect(all.some((id) => id.startsWith('transfusion-'))).toBe(false);
  });

  it('데이터 검증에 주사부위 정리 오류가 없다', () => {
    const r = getValidationReport();
    const issues = [...r.loadIssues, ...r.relationIssues].filter((i) => i.file.includes('injection-sites'));
    expect(issues).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it('주소 #/sites', () => {
    expect(parseHash('#/sites')).toEqual({ page: 'sites' });
  });
});
