import { compileExpression } from '../../src/engine/grading/alias-matcher';
import { normalizeText, prepareAnswer } from '../../src/engine/grading/normalization';
import { aliasRegistry } from '../../src/engine/grading/rule-store';

const has = (answer: string, expr: string) => compileExpression(expr, aliasRegistry).test(prepareAnswer(answer).compact);

describe('답안 정규화', () => {
  it('원래 답안과 정규화 답안을 모두 보존한다', () => {
    const p = prepareAnswer('  주사바늘을 90° 각도로  삽입함 ');
    expect(p.original).toBe('  주사바늘을 90° 각도로  삽입함 ');
    expect(p.normalized).toBe('주사바늘을 90도 각도로 삽입함');
  });
  it.each([
    ['90°', '90도'],
    ['직각', '90도'],
    ['5 mL', '5 ml'],
    ['5cc', '5ml'],
    ['5 CC', '5 ml'],
    ['23G', '23gauge'],
    ['23 게이지', '23gauge'],
    ['10 U', '10u'],
    ['10단위', '10u'],
    ['15~20gtts/min', '15~20gtt/min'],
    ['분당 20방울', '20gtt/min'],
    ['100cc/hr', '100ml/hr'],
    ['시간당 100mL', '100ml/hr'],
    ['20gtt/cc', '20gtt/ml'],
    ['2분의 1', '1/2'],
    ['ＡＢＣ　１２', 'abc 12'],
  ])('단위·표기: %s → %s', (a, b) => expect(normalizeText(a)).toBe(b));
  it('인슐린 U를 mL로 바꾸지 않는다', () => expect(normalizeText('인슐린 4U')).toBe('인슐린 4u'));
  it('숫자·부정·방향 표현을 지우지 않는다', () => {
    const n = normalizeText('좌측 삼각근에 0.5mL 주사하고 마사지하지 않는다');
    for (const w of ['좌측', '0.5ml', '않는다']) expect(n).toContain(w);
  });
  it('소수점은 compact에서도 남는다', () => expect(prepareAnswer('0.1 mL').compact).toBe('0.1ml'));
  it('띄어쓰기·문장부호 차이는 무시한다', () => {
    expect(has('손 소독 제로 손 위생', '{hh.rub-agent}')).toBe(true);
    expect(has('손소독제로, 손위생!', '{hh.hygiene-act}')).toBe(true);
  });
  it.each([
    ['근육주사', 'IM'],
    ['근육주사', 'I.M.'],
  ])('약어는 규칙에서 허용할 때만: %s / %s', (_, abbr) => expect(prepareAnswer(abbr).compact).toBe('im'));
  it('동의어 전역 치환을 하지 않는다(손씻기 ≠ 손소독)', () => {
    expect(has('물과 비누로 손을 씻는다', '{hh.rub-agent}')).toBe(false);
    expect(has('손소독제로 손위생', '{hh.wash-act}')).toBe(false);
  });
  it('약카드와 환자확인팔찌는 다른 묶음이다', () => {
    expect(has('환자확인팔찌', '{pid.med-card}')).toBe(false);
    expect(has('약카드', '{pid.wristband}')).toBe(false);
  });
  it('주사바늘 / 주삿바늘 / 주사침 표현은 규칙에서 함께 허용할 수 있다', () => {
    for (const a of ['주사바늘', '주삿바늘', '주사침']) expect(has(a, '{obj.needle}')).toBe(true);
  });
  it('*는 부정 표현을 건너뛰어 붙지 않는다', () => expect(has('손을 씻지 않고 손소독제', '손*씻*소독제')).toBe(false));
  it('절은 문장부호와 "~고/~후/~다음" 뒤에서 나뉜다', () => {
    expect(prepareAnswer('손을 씻은 후 약을 준비하고, 대상자에게 간다').clauses.length).toBe(3);
  });
});
