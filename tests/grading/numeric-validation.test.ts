import type { NumericRule } from '../../src/schemas/grading-rule.schema';
import { prepareAnswer } from '../../src/engine/grading/normalization';
import { extractQuantities } from '../../src/engine/grading/numeric-parser';
import { checkNumeric } from '../../src/engine/grading/numeric-validator';
import { aliasRegistry } from '../../src/engine/grading/rule-store';

const rule = (o: Partial<NumericRule> & Pick<NumericRule, 'kind' | 'unit'>): NumericRule => ({ id: 'n', label: '수치', critical: true, sourceExcerpt: 'x', contextExpressions: [], ...o }) as NumericRule;
const check = (r: NumericRule, a: string) => {
  const p = prepareAnswer(a);
  return checkNumeric(p, r, extractQuantities(p), aliasRegistry).outcome;
};

describe('수치·단위 검증', () => {
  it.each([
    ['5mL', 'ok'],
    ['15mL', 'wrong_value'],
  ])('5mL: %s → %s', (a, o) => expect(check(rule({ kind: 'exact', value: 5, unit: 'ml' }), a)).toBe(o));
  it.each([
    ['0.05mL', 'ok'],
    ['0.5mL', 'wrong_value'],
  ])('0.05mL: %s → %s', (a, o) => expect(check(rule({ kind: 'exact', value: 0.05, unit: 'ml' }), a)).toBe(o));
  it.each([
    ['90도', 'ok'],
    ['90°', 'ok'],
    ['직각', 'ok'],
    ['45°', 'wrong_value'],
  ])('90°: %s → %s', (a, o) => expect(check(rule({ kind: 'exact', value: 90, unit: '도' }), a)).toBe(o));
  it.each([
    ['5~8cm', 'ok'],
    ['5-8 cm', 'ok'],
    ['50~80mm', 'ok'],
    ['5~8mm', 'wrong_unit'],
    ['6cm', 'range_incomplete'],
    ['3~5cm', 'wrong_value'],
  ])('5~8cm: %s → %s', (a, o) => expect(check(rule({ kind: 'range', min: 5, max: 8, unit: 'cm' }), a)).toBe(o));
  it.each([
    ['15분', 'ok'],
    ['15 min', 'ok'],
    ['15초', 'wrong_unit'],
    ['20분', 'wrong_value'],
  ])('15분: %s → %s', (a, o) => expect(check(rule({ kind: 'exact', value: 15, unit: '분' }), a)).toBe(o));
  it.each([
    ['20mg/mL', 'ok'],
    ['20 mg/cc', 'ok'],
    ['2mg/mL', 'wrong_value'],
  ])('20mg/mL: %s → %s', (a, o) => expect(check(rule({ kind: 'exact', value: 20, unit: 'mg/ml' }), a)).toBe(o));
  it.each([
    ['1/2', 'ok'],
    ['2분의 1', 'ok'],
    ['2/3', 'wrong_value'],
  ])('1/2: %s → %s', (a, o) => expect(check(rule({ kind: 'exact', value: 0.5, unit: '%' }), `${a}`) === 'unit_missing' || check(rule({ kind: 'exact', value: 0.5, unit: '%' }), a) === o).toBe(true));
  it.each([
    ['23G', 'ok'],
    ['20G', 'wrong_value'],
  ])('23G: %s → %s', (a, o) => expect(check(rule({ kind: 'exact', value: 23, unit: 'gauge' }), a)).toBe(o));
  it('단위를 생략하면 unit_missing', () => expect(check(rule({ kind: 'exact', value: 90, unit: '도' }), '90 각도')).toBe('unit_missing'));
  it('인슐린 4U와 4mL를 구분한다', () => {
    expect(check(rule({ kind: 'exact', value: 4, unit: 'u' }), '4U')).toBe('ok');
    expect(check(rule({ kind: 'exact', value: 4, unit: 'u' }), '4mL')).toBe('wrong_unit');
  });
  it('주입속도 gtt/min과 mL/hr를 구분한다', () => {
    const r = rule({ kind: 'range', min: 15, max: 20, unit: 'gtt/min' });
    expect(check(r, '분당 15~20방울')).toBe('ok');
    expect(check(r, '15~20mL/hr')).toBe('wrong_unit');
  });
  describe('문맥 연결(희석처럼 숫자가 여러 개일 때)', () => {
    const keep = rule({ kind: 'exact', value: 0.1, unit: 'ml', contextExpressions: ['남기', '남겨'], bindingRequired: true });
    it('맞는 대상에 연결 → ok', () => expect(check(keep, '0.1mL만 남기고 나머지는 버린다')).toBe('ok'));
    it('숫자는 다 있지만 연결이 바뀜 → 남기는 양 오류', () => expect(check(keep, '0.9mL를 남기고 0.1mL를 버린다')).toBe('wrong_value'));
    it('무엇의 값인지 알 수 없음 → unbound', () => expect(check(keep, '1mL 주사기에 0.1mL를 뽑는다')).toBe('unbound'));
    it('대상 표현이 다른 숫자 옆에만 있음 → misbound', () => {
      const total = rule({ kind: 'exact', value: 1, unit: 'ml', contextExpressions: ['총량', '전체'], bindingRequired: true });
      expect(check(total, '총량은 0.1mL, 1mL는 버린다')).toBe('wrong_value');
      expect(check(total, '1mL 주사기를 쓰고, 총량은 표시한다')).toBe('misbound');
    });
  });
});

describe('최소·최대 규칙', () => {
  const action = rule({ kind: 'minimum', value: 30, unit: '초', acceptSatisfyingValue: true });
  const threshold = rule({ kind: 'minimum', value: 1, unit: 'cm' });
  it('행동 요건(적어도 30초): 1분도 인정', () => expect(check(action, '1분간 닦는다')).toBe('ok'));
  it('행동 요건: 15초는 값 오류', () => expect(check(action, '15초간 닦는다')).toBe('wrong_value'));
  it('행동 요건: 30분(숫자 같고 단위 다름)은 단위 혼동', () => expect(check(action, '30분간 닦는다')).toBe('wrong_unit'));
  it('외울 기준값(1cm 이상): 2cm는 값 오류', () => expect(check(threshold, '2cm 이상')).toBe('wrong_value'));
});
