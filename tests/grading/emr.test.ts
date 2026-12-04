import { gradeEMRCase, gradeEMRRecall, type EMRCaseScenario, type PerformedAction } from '../../src/engine/grading/emr-grader';
import { getEMRExamView } from '../../src/repositories/database-repository';
import samples from '../../src/data/grading-rules/emr-scenarios/samples.json';

const scenarios = samples.scenarios as unknown as EMRCaseScenario[];
const im = scenarios.find((s) => s.id === 'im-case-1')!;
const bst = scenarios.find((s) => s.id === 'sc-bst-case-1')!;
const imActions: PerformedAction[] = [
  { key: 'massage', label: '주사 부위 마사지', expressions: ['마사지'], performed: false },
];

describe('EMR 기록 항목 암기', () => {
  const full = '대상자명, 약명, 용량, 경로, 시간, 서명, 필요시 투약목적, 주사부위, 대상자의 반응, 투약 못한 이유';
  it('원문 항목 전체 → 정답', () => expect(gradeEMRRecall('im', full).status).toBe('correct'));
  it('순서를 바꿔도 정답', () => expect(gradeEMRRecall('im', '서명, 시간, 주사부위, 대상자의 반응, 경로, 용량, 약명, 대상자명, 투약 못한 이유, 필요시 투약목적').status).toBe('correct'));
  it('유사 표현(환자 이름, 약물명, 투여경로, 환자 반응, 간호사 서명) 인정', () => {
    const r = gradeEMRRecall('im', '환자 이름, 약물명, 투여량, 투여경로, 투약시간, 간호사 서명, 필요시 투약 목적, 주사 부위, 환자 반응, 미투약 사유');
    expect(r.status, r.feedback.join('|')).toBe('correct');
  });
  it('항목 하나 누락 → 부분 정답, 누락 항목 표시', () => {
    const r = gradeEMRRecall('im', '대상자명, 약명, 용량, 경로, 시간, 서명, 필요시 투약목적, 대상자의 반응, 투약 못한 이유');
    expect(r.status).toBe('partial');
    expect(r.missingConcepts.map((c) => c.id)).toEqual(['injection-site']);
  });
  it('일반 학습 모드는 조건부 항목(필요시·투약 못한 이유) 없이도 정답', () => {
    expect(gradeEMRRecall('im', '대상자명, 약명, 용량, 경로, 시간, 서명, 주사부위, 대상자의 반응', 'concept').status).toBe('correct');
    expect(gradeEMRRecall('im', '대상자명, 약명, 용량, 경로, 시간, 서명, 주사부위, 대상자의 반응', 'strict_semantic').status).toBe('partial');
  });
  it('실습마다 항목이 다르다 — 수혈 EMR은 투약 항목으로 채점하지 않는다', () => {
    expect(gradeEMRRecall('transfusion', '대상자명, 약명, 용량, 경로, 시간, 서명').status).toBe('incorrect');
    expect(gradeEMRRecall('transfusion', '혈액제제의 종류, 혈액형, irradiation 유무, 수혈량, 주입 시작시간, 주입속도, 수혈 전·중·후 활력징후, 수혈 부작용 발생 유무').status).toBe('correct');
  });
  it('빈 답안 → 미응답', () => expect(gradeEMRRecall('im', '  ').status).toBe('unanswered'));
  it('시험 화면 데이터에는 항목 목록이 없다', () => expect(Object.keys(getEMRExamView('im')).sort()).toEqual(['checklistItemId', 'inputMode', 'skillId']));
  it('7개 실습 모두 원문 항목 그대로 쓰면 정답', () => {
    for (const id of ['oral', 'im', 'sc-bst', 'sc', 'id', 'iv', 'transfusion']) {
      const r = gradeEMRRecall(id, r0(id));
      expect(r.status, `${id}: ${r.feedback.join('|')}`).toBe('correct');
    }
  });
});

import { getEMRDefinition } from '../../src/repositories/database-repository';
function r0(id: string) {
  return getEMRDefinition(id).fields.join(', ');
}

describe('사례 기반 EMR 작성', () => {
  const good = '홍길동 님, 약물A 50mg 근육주사(IM) 09:00 우측 둔부의 복면 부위에 투여함. 투여 후 특이 반응 없음. 김간호(서명)';
  it('사례와 일치하는 기록 → 정답', () => {
    const r = gradeEMRCase('im', im, imActions, good);
    expect(r.status, r.feedback.join('|')).toBe('correct');
  });
  it('항목 이름을 안 써도 값이 맞으면 인정(경로를 문장으로 표현)', () => {
    const r = gradeEMRCase('im', im, imActions, '09:00 홍길동 환자에게 약물A 50mg을 우측 둔부 복면 부위에 근육 투여함. 반응 없음. 김간호 서명');
    expect(r.status, r.feedback.join('|')).toBe('correct');
  });
  it('항목 이름만 쓰고 실제 부위가 없으면 부분 정답', () => {
    const r = gradeEMRCase('im', im, imActions, '홍길동, 약물A 50mg, IM, 09:00, 주사부위, 특이 반응 없음, 김간호 서명');
    expect(r.status).toBe('partial');
    expect(r.fieldResults!.find((f) => f.fieldId === 'injection-site')!.outcome).toBe('label_only');
  });
  it('기록 항목 누락 → 부분 정답', () => {
    const r = gradeEMRCase('im', im, imActions, '홍길동, 약물A 50mg IM 우측 둔부 복면, 특이 반응 없음, 김간호 서명');
    expect(r.status).toBe('partial');
    expect(r.missingConcepts.map((c) => c.id)).toEqual(['time']);
  });
  it('투여 경로 오류 → 오답', () => {
    const r = gradeEMRCase('im', im, imActions, good.replace('근육주사(IM)', '피하주사(SC)'));
    expect(r.status).toBe('incorrect');
    expect(r.incorrectConcepts.map((c) => c.id)).toContain('route');
  });
  it('용량 값 오류(5mg) → 오답', () => expect(gradeEMRCase('im', im, imActions, good.replace('50mg', '5mg')).status).toBe('incorrect'));
  it('용량 단위 오류(50mL) → 오답', () => {
    const r = gradeEMRCase('im', im, imActions, good.replace('50mg', '50mL'));
    expect(r.status).toBe('incorrect');
    expect(r.fieldResults!.find((f) => f.fieldId === 'dose')!.outcome).toBe('wrong_unit');
  });
  it('사례와 다른 부위(좌측) → 오답', () => expect(gradeEMRCase('im', im, imActions, good.replace('우측', '좌측')).status).toBe('incorrect'));
  it('사례와 다른 시간 → 오답', () => expect(gradeEMRCase('im', im, imActions, good.replace('09:00', '10:00')).status).toBe('incorrect'));
  it('시행하지 않은 행동(마사지)을 기록 → 오답', () => {
    const r = gradeEMRCase('im', im, imActions, `${good} 주사 부위를 마사지함.`);
    expect(r.status).toBe('incorrect');
    expect(r.contradictionErrors.map((c) => c.ruleId)).toContain('unperformed:massage');
  });
  it('"마사지하지 않음"은 시행하지 않은 행동 기록이 아니다', () => expect(gradeEMRCase('im', im, imActions, `${good} 마사지하지 않음.`).status).toBe('correct'));
  it('확인되지 않은 반응(발적)을 기록 → 오답', () => expect(gradeEMRCase('im', im, imActions, good.replace('특이 반응 없음', '주사 부위 발적 있음')).status).toBe('incorrect'));
  it('해당하지 않는 조건부 항목(투약 못한 이유)을 기록 → 부분 정답', () => {
    const r = gradeEMRCase('im', im, imActions, `${good} 투약 못한 이유: 없음`);
    expect(r.status).toBe('partial');
  });
  it('혈당·인슐린 사례: 정답 / 인슐린 단위를 mL로 쓰면 오답', () => {
    const ok = '07:30 홍길동 BST 182mg/dL, 인슐린A 4U 피하주사 좌측 복부, 특이 반응 없음, 김간호 서명';
    const r = gradeEMRCase('sc-bst', bst, [], ok);
    expect(r.status, r.feedback.join('|')).toBe('correct');
    expect(gradeEMRCase('sc-bst', bst, [], ok.replace('4U', '4mL')).status).toBe('incorrect');
    expect(gradeEMRCase('sc-bst', bst, [], ok.replace('182mg/dL', '128mg/dL')).status).toBe('incorrect');
  });
});
