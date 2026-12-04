import { loadWrittenFixtures, runWrittenFixture } from './fixture-runner';

/** 수기 시험 채점 테스트 답안(tests/grading/fixtures/written/written.json) */
const fixtures = loadWrittenFixtures();

describe('수기 시험 채점', () => {
  it('테스트 답안 파일이 있다', () => expect(fixtures.length).toBeGreaterThan(0));
  for (const fx of fixtures) {
    it(`${fx.topicId} [${fx.mode}/${fx.case}] ${fx.description}`, () => {
      const { failures, detail } = runWrittenFixture(fx);
      expect(failures, detail).toEqual([]);
    });
  }
});
