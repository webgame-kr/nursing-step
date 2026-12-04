import { gradeWrittenAnswer } from '../../src/engine/grading';
import {
  baseQuestions,
  CATEGORY_LABEL,
  getWrittenQuestionBank,
  questionsOfTopic,
  selectWrittenQuestions,
  WRITTEN_CATEGORIES,
} from '../../src/engine/written';
import { getAllWrittenTopics } from '../../src/repositories/database-repository';

/** STEP 5: 28개 수기 주제 보존·연결, 국소투약, 임상 안전 보류, 출처 구분 */

describe('수기 주제 연결', () => {
  it('데이터의 모든 주제(28개)가 기본 문제 하나씩으로 연결된다', () => {
    const topics = getAllWrittenTopics();
    expect(topics.length).toBe(28);
    const base = baseQuestions();
    expect(base.map((q) => q.topicId)).toEqual(topics.map((t) => t.id));
    for (const q of base) {
      const t = topics.find((x) => x.id === q.topicId)!;
      expect(q.itemId).toBe(`w:${t.id}`);
      expect(q.prompt).toBe(t.practicePrompt);
      expect(q.originLabel).toContain('학교 기출 아님');
      expect(q.page).toBe(t.source.page);
      expect(q.relatedSkillIds).toEqual(t.relatedSkillIds);
    }
  });

  it('카테고리 A~H 개수: 투약 공통 1 · 경구 2 · 근육 3 · 피하 3 · 피내 5 · 국소 7 · 정맥 4 · 수혈 3', () => {
    const counts = Object.fromEntries(WRITTEN_CATEGORIES.map((c) => [c.key, baseQuestions().filter((q) => q.category === c.key).length]));
    expect(counts).toEqual({ 'medication-common': 1, oral: 2, im: 3, sc: 3, id: 5, topical: 7, iv: 4, transfusion: 3 });
    expect(CATEGORY_LABEL.topical).toBe('국소투약');
  });

  it('국소투약 7개 주제는 실습 체크리스트가 없어도 빠지지 않고 출제된다', () => {
    const topical = baseQuestions().filter((q) => q.category === 'topical');
    expect(topical.map((q) => q.topicId)).toEqual(['eye', 'nasal', 'ear', 'nebulizer', 'vaginal', 'rectal', 'powder']);
    expect(topical.every((q) => q.relatedSkillIds.length === 0)).toBe(true);
    const sel = selectWrittenQuestions({ range: { kind: 'category', category: 'topical' }, order: 'source', count: null, seed: 1 });
    expect(sel.questions.map((q) => q.topicId)).toEqual(['eye', 'nasal', 'ear', 'nebulizer', 'vaginal', 'rectal', 'powder']);
  });

  it('여러 실습에 걸친 주제(stopcock)는 원본 relatedSkillIds를 그대로 둔다', () => {
    const q = baseQuestions().find((x) => x.topicId === 'stopcock')!;
    expect(q.relatedSkillIds).toEqual(['iv', 'transfusion']);
  });

  it('문제 ID가 겹치지 않고, 계산 변형은 iv-rate에만 있으며 추가 연습 문제로 표시된다', () => {
    const ids = getWrittenQuestionBank().map((q) => q.questionId);
    expect(new Set(ids).size).toBe(ids.length);
    const variants = getWrittenQuestionBank().filter((q) => q.isVariant);
    expect(variants.length).toBe(4);
    expect(variants.every((q) => q.topicId === 'iv-rate' && q.originLabel.includes('추가 연습 문제'))).toBe(true);
    // 방울계수는 문제마다 명시하고 20으로 고정하지 않는다
    expect(new Set(variants.map((q) => q.calculation!.dropFactor)).size).toBeGreaterThan(1);
    // 원문 예시는 그대로
    const base = questionsOfTopic('iv-rate')[0]!;
    expect(base.calculation).toMatchObject({ volumeMl: 800, durationMinutes: 480, dropFactor: 20 });
  });
});

describe('임상 안전 검토 보류(수혈반응 3개)', () => {
  const HELD = ['transfusion-hemolytic', 'transfusion-febrile', 'transfusion-allergic'];

  it('목록에는 남고 보류 상태·사유가 붙는다', () => {
    for (const id of HELD) {
      const q = baseQuestions().find((x) => x.topicId === id)!;
      expect(q).toBeDefined();
      expect(q.availability).toBe('clinical_hold');
      expect(q.holdReason).toContain('임상 안전');
    }
    expect(baseQuestions().filter((q) => q.availability === 'gradable').length).toBe(25);
  });

  it('전체·실습(수혈) 범위 자동 출제에서 빠지고 제외 목록으로 알려진다', () => {
    const all = selectWrittenQuestions({ range: { kind: 'all' }, order: 'source', count: null, seed: 1 });
    expect(all.questions.some((q) => HELD.includes(q.topicId))).toBe(false);
    expect(all.excluded.map((e) => e.topicId).sort()).toEqual([...HELD].sort());
    const tf = selectWrittenQuestions({ range: { kind: 'skill', skillId: 'transfusion' }, order: 'source', count: null, seed: 1 });
    expect(tf.questions.map((q) => q.topicId)).toEqual(['stopcock']);
    expect(tf.excluded.length).toBe(3);
  });

  it('원문을 그대로 써도 자동 채점하지 않는다(미채점)', () => {
    for (const id of HELD) {
      const t = getAllWrittenTopics().find((x) => x.id === id)!;
      expect(gradeWrittenAnswer(id, t.originalText).status).toBe('ungraded');
    }
  });
});

describe('체크리스트 5 rights와 수기 6원칙은 합치지 않는다', () => {
  it('수기 채점은 수기 원문(6원칙: 기록 포함) 기준이다', () => {
    expect(gradeWrittenAnswer('rights6', '정확한 대상자, 약물, 용량, 경로, 시간, 기록').status).toBe('correct');
    // 체크리스트 5 rights처럼 기록을 빼면 완전 정답이 아니다
    const r = gradeWrittenAnswer('rights6', '정확한 대상자, 약물, 용량, 경로, 시간');
    expect(r.status).toBe('partial');
    expect(r.missingConcepts.map((c) => c.id)).toEqual(['record']);
  });
});

describe('원문 개념이 시험 방식에 연결되는가', () => {
  it('자동 채점 주제 25개는 자유서술 시험에 나오고, 자료집 원문을 그대로 쓰면 정답으로 채점된다', () => {
    const gradable = baseQuestions().filter((q) => q.availability === 'gradable');
    expect(gradable.length).toBe(25);
    const sel = selectWrittenQuestions({ range: { kind: 'all' }, order: 'source', count: null, seed: 1 });
    expect(sel.questions.map((q) => q.topicId)).toEqual(gradable.map((q) => q.topicId));
    const notCorrect = gradable
      .map((q) => ({ id: q.topicId, status: gradeWrittenAnswer(q.topicId, getAllWrittenTopics().find((t) => t.id === q.topicId)!.originalText).status }))
      .filter((x) => x.status !== 'correct');
    expect(notCorrect).toEqual([]);
  });
});
