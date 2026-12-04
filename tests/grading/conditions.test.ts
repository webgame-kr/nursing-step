import { gradeWithRule } from '../../src/engine/grading/checklist-grader';
import { applicability, conditionValue } from '../../src/engine/grading/conditional-rules';
import { startGradingSession } from '../../src/engine/grading/modes';
import { PID_TEXT, pidRule } from './sample-rules';

const unconscious = { scenario: { conditions: { patient_unconscious: true } } };
const conscious = { scenario: { conditions: { patient_unconscious: false } } };
const g = (a: string, ctx = {}, mode: 'concept' | 'strict_semantic' | 'near_verbatim' = 'strict_semantic') => gradeWithRule('checklist', 'test:pid', pidRule, PID_TEXT, a, mode, ctx);

describe('조건부 행동', () => {
  it('조건 참조 해석', () => {
    expect(conditionValue('patient_unconscious', unconscious)).toBe(true);
    expect(conditionValue('!patient_unconscious', unconscious)).toBe(false);
    expect(conditionValue('patient_unconscious', {})).toBeNull();
    expect(applicability('x', [{ conditionKey: 'x', whenUnknown: 'optional', sourceExcerpt: 's' }], {})).toBe('optional');
  });
  it('원문 암기(상황 없음): 무의식 대상자 문구까지 학습 대상', () => {
    const r = g('대상자의 이름, 등록번호를 개방형으로 질문하여 대상자를 확인하고 환자확인팔찌와 약카드를 대조하여 확인한다');
    expect(r.status).toBe('partial');
    expect(r.missingConcepts.map((c) => c.id)).toEqual(['unconscious-clause']);
  });
  it('의식 있는 대상자 상황: 무의식 문구는 평가하지 않음', () => {
    const r = g('대상자의 이름, 등록번호를 개방형으로 질문하여 대상자를 확인하고 환자확인팔찌와 약카드를 대조하여 확인한다', conscious);
    expect(r.status).toBe('correct');
  });
  it('무의식 대상자 상황: 팔찌와 약카드 대조로 확인하면 정답(이름·개방형 질문은 해당 없음)', () => {
    const r = g('환자확인팔찌와 약카드를 대조하여 대상자를 확인한다', unconscious);
    expect(r.status).toBe('correct');
    expect(r.notApplicableConcepts.map((c) => c.id).sort()).toEqual(['name', 'open-question', 'reg-no', 'unconscious-clause']);
  });
  it('무의식 대상자에게 개방형 질문 → 오답', () => {
    expect(g('대상자에게 이름을 개방형으로 질문하여 대상자를 확인하고 팔찌와 약카드를 대조한다', unconscious).status).toBe('incorrect');
  });
  it('환자 이름만 확인한 경우 → 부분 정답', () => {
    const r = g('환자 이름을 물어보고 확인한다');
    expect(r.status).toBe('partial');
    expect(r.missingConcepts.map((c) => c.id)).toEqual(expect.arrayContaining(['reg-no', 'open-question', 'wristband', 'med-card']));
  });
  it('등록번호를 함께 확인하고 팔찌·약카드 대조를 빠뜨림 → 부분 정답', () => {
    const r = g('이름과 등록번호를 개방형으로 질문하여 대상자를 확인한다', conscious);
    expect(r.status).toBe('partial');
    expect(r.missingConcepts.map((c) => c.id).sort()).toEqual(['compare', 'med-card', 'wristband']);
  });
  it('시험 모드는 시작 후 바꿀 수 없다', () => {
    const s = startGradingSession('strict_semantic', { im: '2.0.0-draft' });
    expect(() => {
      (s as { mode: string }).mode = 'concept';
    }).toThrow();
    expect(s.ruleVersions.im).toBe('2.0.0-draft');
  });
});

describe('배타 조건 묶음', () => {
  it('묶음의 한 조건이 참이면 나머지는 거짓으로 본다', async () => {
    const { conditionValue } = await import('../../src/engine/grading/conditional-rules');
    const ctx = { scenario: { conditions: { im_site_deltoid: true } } };
    expect(conditionValue('im_site_gluteal_dorsal', ctx)).toBe(false);
    expect(conditionValue('!im_site_thigh', ctx)).toBe(true);
    expect(conditionValue('patient_unconscious', ctx)).toBeNull();
  });
});
