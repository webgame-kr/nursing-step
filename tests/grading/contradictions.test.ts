import type { ChecklistGradingRule } from '../../src/schemas/grading-rule.schema';
import { gradeWithRule } from '../../src/engine/grading/checklist-grader';
import { RUB_TEXT, WASH_TEXT, rubRule, washRule } from './sample-rules';

const base = { status: 'draft' as const, version: 'test', optionalConcepts: [], numericRules: [], alternativeGroups: [], conditionalRules: [], relationshipRules: [], contradictions: [] };
const MASSAGE_TEXT = '주사 부위를 마사지하지 않는다.';
const massageRule: ChecklistGradingRule = {
  ...base,
  itemId: 't:massage',
  requiredConcepts: [{ id: 'no-massage', label: '마사지하지 않음', acceptedExpressions: ['마사지', '문지르', '문질'], polarity: 'negative', required: true, critical: true, sourceExcerpt: '마사지하지 않는다' }],
};
const RECAP_TEXT = '주사바늘의 뚜껑을 되씌우지 않는다.';
const recapRule: ChecklistGradingRule = {
  ...base,
  itemId: 't:recap',
  requiredConcepts: [{ id: 'no-recap', label: '뚜껑을 되씌우지 않음', acceptedExpressions: ['되씌우', '다시*씌우', '리캡', 'recap'], polarity: 'negative', required: true, critical: true, sourceExcerpt: '되씌우지 않는다' }],
};
const g = (rule: ChecklistGradingRule, ref: string, a: string) => gradeWithRule('checklist', rule.itemId, rule, ref, a, 'strict_semantic', {});

describe('부정 표현·반대 행동', () => {
  it.each([
    ['손소독제로 손위생을 한다', 'correct'],
    ['손소독제로 손위생을 실시함', 'correct'],
    ['손소독제로 손위생을 하지 않는다', 'incorrect'],
    ['손소독제 손위생은 생략한다', 'incorrect'],
    ['손소독제로 손위생 안 함', 'incorrect'],
  ])('손위생: %s → %s', (a, s) => expect(g(rubRule, RUB_TEXT, a).status).toBe(s));
  it.each([
    ['주사 부위를 문지르지 않는다', 'correct'],
    ['주사 부위는 마사지하지 말아야 한다', 'correct'],
    ['마사지 금지', 'correct'],
    ['주사 부위를 마사지한다', 'incorrect'],
    ['주사 부위를 가볍게 문지른다', 'incorrect'],
  ])('마사지: %s → %s', (a, s) => expect(g(massageRule, MASSAGE_TEXT, a).status).toBe(s));
  it.each([
    ['사용한 바늘에 뚜껑을 다시 씌우지 않는다', 'correct'],
    ['사용한 바늘의 뚜껑을 다시 씌운다', 'incorrect'],
  ])('되씌우기: %s → %s', (a, s) => expect(g(recapRule, RECAP_TEXT, a).status).toBe(s));
  it('한 문장의 부정 표현이 다른 행동을 부정하면 오답 처리하지 않는다', () => {
    expect(g(rubRule, RUB_TEXT, '물과 비누로 씻지 않고 손소독제로 손위생을 한다').status).toBe('correct');
  });
  it('부정 표현이 어디에 걸리는지 불확실하면 검토 필요', () => {
    const r = g(rubRule, RUB_TEXT, '손소독제로 손위생을 실시하는 것은 이 단계에서 꼭 필요하지는 않다');
    expect(r.status).toBe('uncertain');
    expect(r.requiresManualReview).toBe(true);
  });
  it('물·비누 손씻기 행에 손소독제 → 잘못된 방법(오답)', () => {
    const r = g(washRule, WASH_TEXT, '손소독제로 손을 소독한다');
    expect(r.status).toBe('incorrect');
    expect(r.contradictionErrors.map((c) => c.ruleId)).toContain('rub-instead');
  });
});

describe('부정 범위', () => {
  const tightRule: ChecklistGradingRule = {
    ...base,
    itemId: 't:tight',
    requiredConcepts: [{ id: 'tight', label: '꽉 조인다', acceptedExpressions: ['꽉*조'], required: true, critical: true, sourceExcerpt: '꽉 조여' }],
  };
  const siteRule: ChecklistGradingRule = {
    ...base,
    itemId: 't:site',
    requiredConcepts: [
      { id: 'site', label: '주사부위', acceptedExpressions: ['주사*부위'], required: true, critical: false, sourceExcerpt: '주사부위' },
      ...massageRule.requiredConcepts,
    ],
  };
  const skinRule: ChecklistGradingRule = {
    ...base,
    itemId: 't:skin',
    requiredConcepts: [{ id: 'skin', label: '피부상태 확인', acceptedExpressions: ['피부*상태'], required: true, critical: true, sourceExcerpt: '피부상태' }],
  };
  it('연결 어미로 끝난 서술은 뒤의 부정에 묶이지 않는다(꽉 조여서 떨어지지 않도록)', () => {
    expect(g(tightRule, '꽉 조여 고정한다', '꽉 조여서 떨어지지 않도록 고정한다.').status).toBe('correct');
  });
  it('조사로 끝난 명사구 뒤 다른 동사의 부정은 명사구를 부정하지 않는다(주사부위는 마사지하지 않는다)', () => {
    const r = g(siteRule, '주사부위는 마사지하지 않는다.', '주사부위는 마사지하지 않는다.');
    expect(r.status).toBe('correct');
    expect(r.incorrectConcepts).toEqual([]);
  });
  it('명사구 + 일반 동사(확인하지 않는다)는 그 명사구의 부정이다', () => {
    expect(g(skinRule, '피부상태를 확인한다.', '피부상태는 확인하지 않는다.').status).toBe('incorrect');
  });
  it('편안하게·불안한·피하조직은 부정 표지가 아니다', () => {
    const r: ChecklistGradingRule = { ...base, itemId: 't:c', requiredConcepts: [{ id: 'c', label: '대상자', acceptedExpressions: ['대상자'], required: true, critical: true, sourceExcerpt: '대상자' }] };
    for (const a of ['대상자를 편안하게 해준다.', '대상자의 불안한 마음을 살핀다.', '대상자의 피하조직 두께를 본다.']) expect(g(r, '대상자', a).status).toBe('correct');
  });
  it('줄바꿈과 "~되"는 절 경계다', () => {
    expect(g(massageRule, MASSAGE_TEXT, '알코올 솜으로 살짝 누르되 주사 부위는 마사지하지 않는다.').status).toBe('correct');
  });
});
