import { buildStudyResult, createSession, recordAttempt, type StudyResult, type StudySession } from '../../src/engine/learning';
import {
  fillWrittenBlanks,
  generateWrittenBlanks,
  selectWrittenQuestions,
  writtenBlankCandidates,
  writtenHistory,
} from '../../src/engine/written';
import {
  blankWFinalize,
  blankWInit,
  blankWKey,
  coverWFinalize,
  coverWInit,
  encodeBlankAnswer,
  referenceWInit,
  writeFinalize,
  writeInit,
  type BlankWState,
  type CoverWState,
  type WriteState,
} from '../../src/features/modes/written/logic';
import { getAllWrittenTopics, getWrittenTopicById } from '../../src/repositories/database-repository';

/** 수기 모드: 출제 범위·순서·문항 수, 문제 고정(새로고침), 빈칸, 가리기, 결과 */

function sess<S>(mode: 'w_write' | 'w_calc' | 'w_blank' | 'w_cover', state: S, difficulty: 'basic' | 'advanced' | 'exam' = 'exam'): StudySession<S> {
  return createSession<S>({ skillId: 'written', mode, range: { kind: 'all' }, selectedItemIds: [], difficulty, modeState: state, seed: 3 });
}

describe('출제 범위·순서·문항 수', () => {
  it('문항 수를 넘게 요청해도 같은 문제를 반복하지 않고 가능한 수만 낸다', () => {
    const s = selectWrittenQuestions({ range: { kind: 'category', category: 'im' }, order: 'random', count: 10, seed: 5 });
    expect(s.availableCount).toBe(3);
    expect(s.questions.length).toBe(3);
    expect(new Set(s.questions.map((q) => q.questionId)).size).toBe(3);
  });
  it('자료집 순서·같은 시드 무작위는 같은 결과', () => {
    const src = selectWrittenQuestions({ range: { kind: 'all' }, order: 'source', count: null, seed: 1 });
    expect(src.questions.map((q) => q.topicId)).toEqual(getAllWrittenTopics().map((t) => t.id).filter((id) => !id.startsWith('transfusion-')));
    const a = selectWrittenQuestions({ range: { kind: 'all' }, order: 'random', count: 5, seed: 42 });
    const b = selectWrittenQuestions({ range: { kind: 'all' }, order: 'random', count: 5, seed: 42 });
    expect(a.questions.map((q) => q.questionId)).toEqual(b.questions.map((q) => q.questionId));
  });
  it('실습별 범위는 relatedSkillIds 기준(근육주사 → 6원칙 + 근육주사 3개)', () => {
    const s = selectWrittenQuestions({ range: { kind: 'skill', skillId: 'im' }, order: 'source', count: null, seed: 1 });
    expect(s.questions.map((q) => q.topicId)).toEqual(['rights6', 'im-equipment', 'im-sites', 'im-contra']);
  });
  it('계산 범위는 원문 예시 + 변형 4문제', () => {
    const s = selectWrittenQuestions({ range: { kind: 'calculation' }, order: 'source', count: null, seed: 1 });
    expect(s.questions.map((q) => q.questionId)).toEqual(['wq:iv-rate', 'wq:iv-rate:v1', 'wq:iv-rate:v2', 'wq:iv-rate:v3', 'wq:iv-rate:v4']);
  });
  it('이전 오답·취약 우선: 기록에서 계산(자기평가·검토 필요 제외)', () => {
    const fake = (rows: Array<[string, string, 'auto' | 'self']>, at: string) =>
      ({ domain: 'written', mode: 'w_write', finishedAt: at, rows: rows.map(([itemId, status, judgedBy]) => ({ itemId, status, judgedBy })) }) as unknown as StudyResult;
    const h = writtenHistory([
      fake([['w:eye', 'incorrect', 'auto'], ['w:ear', 'partial', 'auto'], ['w:nasal', 'incorrect', 'self'], ['w:rights6', 'uncertain', 'auto']], '2026-12-01'),
      fake([['w:ear', 'correct', 'auto']], '2026-12-02'),
    ]);
    expect([...h.wrongTopicIds]).toEqual(['eye']);
    const weak = selectWrittenQuestions({ range: { kind: 'category', category: 'topical' }, order: 'weak_first', count: 2, seed: 1 }, h);
    expect(weak.questions[0]!.topicId).toBe('eye');
    const wrong = selectWrittenQuestions({ range: { kind: 'wrong' }, order: 'source', count: null, seed: 1 }, h);
    expect(wrong.questions.map((q) => q.topicId)).toEqual(['eye']);
  });
});

describe('자유서술 시험(w_write) · 계산(w_calc)', () => {
  it('itemIds로 시작하면 보류 주제는 빼고 제외 목록에 남긴다', () => {
    const st = writeInit(false)({ skillId: 'written', items: [], itemIds: ['w:stopcock', 'w:transfusion-febrile'], seed: 1, difficulty: 'exam', conditions: {}, options: {} });
    expect(st.questionIds).toEqual(['wq:stopcock']);
    expect(st.excluded.map((e) => e.topicId)).toEqual(['transfusion-febrile']);
  });
  it('설정이 고른 문제 ID 순서를 그대로 고정한다(새로고침해도 같은 문제)', () => {
    const opts = { questionIds: 'wq:ear,wq:eye,wq:ear' };
    const a = writeInit(false)({ skillId: 'written', items: [], itemIds: [], seed: 1, difficulty: 'exam', conditions: {}, options: opts });
    expect(a.questionIds).toEqual(['wq:ear', 'wq:eye']);
    // 저장 → 복원(JSON) 후에도 같은 문제로 채점된다
    const restored = JSON.parse(JSON.stringify(a)) as WriteState;
    expect(restored.questionIds).toEqual(a.questionIds);
  });
  it('w_calc는 itemIds가 없어도 계산 문제(원문 예시 + 변형)만 낸다', () => {
    const st = writeInit(true)({ skillId: 'written', items: [], itemIds: [], seed: 1, difficulty: 'exam', conditions: {}, options: {} });
    expect(st.questionIds.length).toBe(5);
  });
  it('실전: 빈 답은 미응답, 일부 제출로 표시, 행은 문제마다 하나', () => {
    const st = writeInit(false)({ skillId: 'written', items: [], itemIds: ['w:id-sites', 'w:stopcock'], seed: 1, difficulty: 'exam', conditions: {}, options: {} });
    const s = sess('w_write', { ...st, answers: { 'wq:id-sites': '전박의 내측, 흉곽 상부, 견갑골 아래쪽' } });
    const out = writeFinalize(s);
    expect(out.rows.map((r) => [r.itemId, r.status])).toEqual([
      ['w:id-sites', 'correct'],
      ['w:stopcock', 'unanswered'],
    ]);
    expect(out.partial).toBe(true);
    const res = buildStudyResult(s as StudySession, out.rows, { id: 'r1', orderMatters: false, gradingModeUsed: true });
    expect(res.domain).toBe('written');
    expect(res.summary.correct).toBe(1);
  });
  it('연습: 첫 채점이 결과에 남는다(다시 맞혀도 첫 오답 유지)', () => {
    const st = writeInit(false)({ skillId: 'written', items: [], itemIds: ['w:stopcock'], seed: 1, difficulty: 'advanced', conditions: {}, options: {} });
    let s = sess('w_write', st, 'advanced');
    s = recordAttempt(s, 'wq:stopcock', 'w:stopcock', '약물 투여', false);
    s = recordAttempt(s, 'wq:stopcock', 'w:stopcock', '정맥을 통해 2가지 이상의 약물투여를 지속적 또는 간헐적으로 하기 위함', true);
    s = { ...s, modeState: { ...s.modeState, answers: { 'wq:stopcock': '정맥을 통해 2가지 이상의 약물투여를 지속적 또는 간헐적으로 하기 위함' } } };
    const row = writeFinalize(s).rows[0]!;
    expect(row.status).not.toBe('correct');
    expect(row.firstAttemptCorrect).toBe(false);
    expect(s.attemptHistory.length).toBe(2);
  });
});

describe('빈칸(w_blank)', () => {
  it('빈칸은 원문에 정확히 한 번 나오는 표현이고 위치가 원문과 같다(보류 주제는 만들지 않음)', () => {
    const ids = getAllWrittenTopics().map((t) => t.id);
    for (const d of ['basic', 'advanced'] as const) {
      const { questions, skipped } = generateWrittenBlanks(ids, d, 9);
      for (const q of questions) {
        const text = getWrittenTopicById(q.topicId)!.originalText;
        for (const s of q.spans) {
          expect(text.slice(s.start, s.end)).toBe(s.answer);
          expect(text.indexOf(s.answer)).toBe(text.lastIndexOf(s.answer));
        }
      }
      for (const id of ['transfusion-hemolytic', 'transfusion-febrile', 'transfusion-allergic']) {
        expect(skipped.find((x) => x.topicId === id)?.reason).toBe('임상 안전 검토 보류');
      }
    }
    expect(writtenBlankCandidates('transfusion-allergic').spans).toEqual([]);
  });
  it('원문으로 채우면 원문과 같은 문장이고 정답, 수치를 바꾸면 틀림', () => {
    const st = blankWInit({ skillId: 'written', items: [], itemIds: ['w:sc-equipment', 'w:id-equipment', 'w:fasting-glucose'], seed: 2, difficulty: 'advanced', conditions: {}, options: {} });
    // 공복 혈당은 원문 전체가 수치 하나라 빈칸으로 만들면 원문 전체를 가리게 되므로 만들지 않는다
    expect(st.questions.map((q) => q.topicId)).toEqual(['sc-equipment', 'id-equipment']);
    expect(st.skipped.map((x) => x.topicId)).toEqual(['fasting-glucose']);
    for (const q of st.questions) {
      const text = getWrittenTopicById(q.topicId)!.originalText;
      expect(fillWrittenBlanks(text, q.spans, q.spans.map((s) => s.answer))).toBe(text);
    }
    const [fbs, ide] = st.questions as [BlankWState['questions'][0], BlankWState['questions'][0]];
    let s = sess<BlankWState>('w_blank', st, 'advanced');
    s = recordAttempt(s, blankWKey(fbs.topicId), 'w:sc-equipment', encodeBlankAnswer(fbs.spans.map((x) => x.answer)), true);
    s = recordAttempt(s, blankWKey(ide.topicId), 'w:id-equipment', encodeBlankAnswer(ide.spans.map(() => '5㎖')), false);
    const rows = blankWFinalize(s).rows;
    expect(rows[0]!.status).toBe('correct');
    expect(rows[1]!.status).not.toBe('correct');
    expect(rows[1]!.itemId).toBe('w:id-equipment');
  });
  it('같은 시드면 같은 빈칸(새로고침 뒤 같은 문제)', () => {
    const a = generateWrittenBlanks(['im-sites', 'oral-education'], 'advanced', 77);
    const b = generateWrittenBlanks(['im-sites', 'oral-education'], 'advanced', 77);
    expect(a).toEqual(b);
  });
});

describe('가리기(w_cover) · 원문 학습(w_reference)', () => {
  it('가리기 결과는 자기평가 행(judgedBy self)이고 자동 채점 점수에 들어가지 않는다', () => {
    const st = coverWInit({ skillId: 'written', items: [], itemIds: ['w:eye', 'w:transfusion-hemolytic'], seed: 1, difficulty: 'basic', conditions: {}, options: {} });
    expect(st.questionIds).toEqual(['wq:eye']);
    const s = { ...sess<CoverWState>('w_cover', st, 'basic'), selfRatings: { 'w:eye': 'partial' as const } };
    const out = coverWFinalize(s);
    expect(out.rows[0]).toMatchObject({ itemId: 'w:eye', judgedBy: 'self', status: 'ungraded' });
    const res = buildStudyResult(s as StudySession, out.rows, { id: 'r2', orderMatters: false, gradingModeUsed: false });
    expect(res.summary.practiceScore).toBeNull();
    expect(res.selfRatings).toEqual({ 'w:eye': 'partial' });
  });
  it('원문 학습은 보류 주제도 숨기지 않는다', () => {
    const st = referenceWInit({ skillId: 'written', items: [], itemIds: [], seed: 1, difficulty: 'basic', conditions: {}, options: {} });
    expect(st.topicIds.length).toBe(28);
    expect(st.topicIds).toContain('transfusion-allergic');
  });
});
