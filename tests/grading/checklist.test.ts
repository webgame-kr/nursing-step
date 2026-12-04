import { getChecklistItem } from '../../src/repositories/database-repository';
import { loadChecklistFixtures, runChecklistFixture } from './fixture-runner';

/** 실습별 체크리스트 채점 테스트 답안(tests/grading/fixtures/checklist/<skillId>.json)을 모두 실행한다. */
const files = loadChecklistFixtures();

describe('체크리스트 테스트 답안', () => {
  it('테스트 답안 파일이 있다', () => expect(files.length).toBeGreaterThan(0));
});

for (const parsed of files) {
  describe(`체크리스트 채점 — ${parsed.skillId}`, () => {
    for (const fx of parsed.fixtures) {
      it(`${fx.itemId} [${fx.mode}/${fx.case}] ${fx.description}`, () => {
        expect(getChecklistItem(fx.itemId), '없는 항목 ID').toBeDefined();
        const { failures, detail } = runChecklistFixture(fx);
        expect(failures, detail).toEqual([]);
      });
    }
  });
}
