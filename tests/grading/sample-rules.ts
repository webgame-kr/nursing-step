import type { ChecklistGradingRule } from '../../src/schemas/grading-rule.schema';

/** 엔진 단위 테스트용 예시 규칙(실제 규칙 파일과 같은 형식). 원문: im:1, im:6, oral:7 */
const base = { status: 'draft' as const, version: 'test', optionalConcepts: [], numericRules: [], alternativeGroups: [], conditionalRules: [], relationshipRules: [] };

export const WASH_TEXT = '물과 비누로 손을 씻는다.';
export const washRule: ChecklistGradingRule = {
  ...base,
  itemId: 'test:wash',
  requiredConcepts: [
    { id: 'hand-hygiene', label: '손위생 실시', acceptedExpressions: ['{hh.wash-act}', '{hh.hygiene-act}'], required: true, critical: true, sourceExcerpt: '손을 씻는다' },
    { id: 'wash-method', label: '씻는 방법(물·비누 손씻기)', acceptedExpressions: ['{hh.soap-water}', '{hh.wash-act}'], required: true, critical: false, sourceExcerpt: '물과 비누로 손을 씻는다' },
    { id: 'soap-water', label: '물과 비누', acceptedExpressions: ['{hh.soap-water}'], required: true, critical: false, sourceExcerpt: '물과 비누로' },
  ],
  contradictions: [{ id: 'rub-instead', label: '물·비누 손씻기 대신 손소독제 사용', expressions: ['{hh.rub-agent}'], severity: 'major', sourceExcerpt: '물과 비누로 손을 씻는다' }],
};

export const RUB_TEXT = '손소독제로 손위생을 실시한다.';
export const rubRule: ChecklistGradingRule = {
  ...base,
  itemId: 'test:rub',
  requiredConcepts: [
    { id: 'hand-hygiene', label: '손위생 실시', acceptedExpressions: ['{hh.hygiene-act}', '{hh.rub-agent}'], required: true, critical: true, sourceExcerpt: '손위생을 실시한다' },
    { id: 'rub-agent', label: '손소독제 사용', acceptedExpressions: ['{hh.rub-agent}'], required: true, critical: false, sourceExcerpt: '손소독제로' },
  ],
  contradictions: [{ id: 'wash-instead', label: '손소독제 대신 물·비누 손씻기', expressions: ['{hh.soap-water}', '{hh.wash-act}'], severity: 'major', sourceExcerpt: '손소독제로 손위생을 실시한다' }],
};

export const PID_TEXT = '대상자의 이름, 등록번호 등을 개방형으로 질문하여 대상자를 확인하고, 환자확인팔찌와 약카드를 대조하여 대상자를 확인한다. 단, 무의식 대상자의 경우 환자확인팔찌와 약카드를 통해 대상자를 확인한다.';
export const pidRule: ChecklistGradingRule = {
  ...base,
  itemId: 'test:pid',
  requiredConcepts: [
    { id: 'confirm', label: '대상자 확인', acceptedExpressions: ['{pid.confirm}'], required: true, critical: true, sourceExcerpt: '대상자를 확인한다' },
    { id: 'name', label: '이름', acceptedExpressions: ['{pid.name}'], required: true, critical: false, sourceExcerpt: '대상자의 이름', appliesWhen: '!patient_unconscious' },
    { id: 'reg-no', label: '등록번호', acceptedExpressions: ['{pid.reg-no}'], required: true, critical: false, sourceExcerpt: '등록번호', appliesWhen: '!patient_unconscious' },
    { id: 'open-question', label: '개방형 질문', acceptedExpressions: ['{pid.open-question}'], required: true, critical: false, sourceExcerpt: '개방형으로 질문하여', appliesWhen: '!patient_unconscious' },
    { id: 'wristband', label: '환자확인팔찌', acceptedExpressions: ['{pid.wristband}'], required: true, critical: false, sourceExcerpt: '환자확인팔찌' },
    { id: 'med-card', label: '약카드', acceptedExpressions: ['{pid.med-card}'], required: true, critical: false, sourceExcerpt: '약카드' },
    { id: 'compare', label: '팔찌와 약카드 대조', acceptedExpressions: ['{act.compare}', '통해*확인'], required: true, critical: false, sourceExcerpt: '대조하여' },
    { id: 'unconscious-clause', label: '무의식 대상자 확인 방법', acceptedExpressions: ['{pid.unconscious}'], required: true, critical: false, recallOnly: true, sourceExcerpt: '단, 무의식 대상자의 경우' },
  ],
  conditionalRules: [{ conditionKey: 'patient_unconscious', whenUnknown: 'required', sourceExcerpt: '단, 무의식 대상자의 경우 환자확인팔찌와 약카드를 통해 대상자를 확인한다' }],
  contradictions: [
    { id: 'open-question-unconscious', label: '무의식 대상자에게 개방형 질문', expressions: ['{pid.open-question}'], severity: 'major', sourceExcerpt: '무의식 대상자의 경우 환자확인팔찌와 약카드를 통해 대상자를 확인한다', appliesWhen: 'patient_unconscious' },
  ],
};
