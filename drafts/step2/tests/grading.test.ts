import {
  checklistRules,
  database,
  effectiveChecklistGrading,
  effectiveWrittenGrading,
  getChecklistItem,
  getSkill,
  writtenRules,
} from '../src/domain/database';
import type { Grading } from '../src/domain/schema';
import { gradeEmr } from '../src/grading/emr';
import { gradeAnswer } from '../src/grading/grade';
import { CANONICAL_UNITS, compactText, expressionToRegExp } from '../src/grading/normalize';
import { extractQuantities } from '../src/grading/numbers';

const allItems = database.skills.flatMap((s) => s.checklist);
const topics = database.writtenExam.topics;

describe('정규화와 수치 추출', () => {
  it('㎖·cc·G·° 표기를 표준 단위로 맞춘다', () => {
    const q = extractQuantities('주사기(1~3㎖), 바늘(23G~27G), 45°~90°, 3cc');
    expect(q.map((x) => [x.min, x.max, x.unit])).toEqual([
      [1, 3, 'ml'],
      [23, 27, 'g'],
      [45, 90, '도'],
      [3, 3, 'ml'],
    ]);
  });

  it('분수와 소수 범위를 읽는다', () => {
    const q = extractQuantities('1/2~5/8인치, 0.5-0.9cm, 70~110 mg/dL');
    expect(q.map((x) => [x.min, x.max, x.unit])).toEqual([
      [0.5, 0.625, '인치'],
      [0.5, 0.9, 'cm'],
      [70, 110, 'mg/dl'],
    ]);
  });

  it('방울/분, 방울/cc를 구분한다', () => {
    const q = extractQuantities('800cc×20방울/cc ÷ 480 = 약 33.3방울/분');
    expect(q.find((x) => x.unit === 'gtt/min')?.min).toBe(33.3);
    expect(q.find((x) => x.unit === 'gtt/ml')?.min).toBe(20);
  });

  it('띄어쓰기 차이를 무시하고 * 는 짧은 간격을 허용한다', () => {
    expect(expressionToRegExp('손을 씻').test(compactText('손을   깨끗이 씻는다'))).toBe(false);
    expect(expressionToRegExp('손*씻').test(compactText('손을 깨끗이 씻는다'))).toBe(true);
  });
});

const sample: Grading = {
  status: 'draft_rule',
  requiredConcepts: [
    { label: '주사기', acceptedExpressions: ['주사기'] },
    { label: '바늘', acceptedExpressions: ['바늘'] },
  ],
  numericConstraints: [{ label: '주사기 용량', unit: 'ml', min: 1, max: 3 }],
  contradictions: ['바늘을 다시 씌운다'],
};

describe('채점 모드', () => {
  it('strict_semantic은 단위까지 요구한다', () => {
    expect(gradeAnswer('주사기 1~3ml, 바늘', sample, '', 'strict_semantic').passed).toBe(true);
    expect(gradeAnswer('주사기 1~3, 바늘', sample, '', 'strict_semantic').passed).toBe(false);
  });

  it('concept는 단위 생략은 봐주지만 수치는 요구한다', () => {
    expect(gradeAnswer('주사기 1~3, 바늘', sample, '', 'concept').passed).toBe(true);
    expect(gradeAnswer('주사기, 바늘', sample, '', 'concept').passed).toBe(false);
    expect(gradeAnswer('주사기 1~3cm, 바늘', sample, '', 'concept').passed).toBe(false);
  });

  it('반대 표현이 있으면 실패한다', () => {
    const r = gradeAnswer('주사기 1~3ml, 바늘을 다시 씌운다', sample, '', 'strict_semantic');
    expect(r.passed).toBe(false);
    expect(r.contradictionsFound).toEqual(['바늘을 다시 씌운다']);
  });

  it('near_verbatim은 원문 유사도도 본다', () => {
    const original = '주사기(1~3ml)와 바늘을 준비한다';
    expect(gradeAnswer(original, sample, original, 'near_verbatim').passed).toBe(true);
    expect(gradeAnswer('바늘, 주사기 1~3ml', sample, original, 'near_verbatim').passed).toBe(false);
  });

  it('빈 답안은 실패', () => {
    expect(gradeAnswer('  ', sample, '', 'concept')).toMatchObject({ status: 'empty', passed: false });
  });
});

describe('안전장치: 규칙 없는 항목과 보류 주제는 절대 정답 처리하지 않는다', () => {
  const unruled = allItems.filter((c) => effectiveChecklistGrading(c).status === 'requires_concept_rule_authoring');

  it.each(unruled.map((c) => [c.id, c] as const))('%s: 원문을 그대로 써도 rule_pending', (_id, c) => {
    const r = gradeAnswer(c.originalText, effectiveChecklistGrading(c), c.originalText, 'concept');
    expect(r.status).toBe('rule_pending');
    expect(r.passed).toBeNull();
  });

  it('빈 규칙에 draft_rule 표시가 붙어 있어도 정답 처리하지 않는다', () => {
    const empty: Grading = { status: 'draft_rule', requiredConcepts: [], numericConstraints: [], contradictions: [] };
    expect(gradeAnswer('아무 답', empty, '아무 답', 'concept').passed).toBeNull();
  });

  it.each(topics.filter((t) => t.gradingStatus === 'hold_for_clinical_review').map((t) => [t.id, t] as const))(
    '%s: 원문을 그대로 써도 clinical_hold',
    (_id, t) => {
      const r = gradeAnswer(t.originalText, effectiveWrittenGrading(t), t.originalText, 'concept');
      expect(r.status).toBe('clinical_hold');
      expect(r.passed).toBeNull();
    },
  );
});

/** 작성된 규칙 전체에 대한 무결성 검사 */
const ruleCases = [
  ...Object.entries(checklistRules).map(([id, rule]) => ({ kind: 'checklist', id, rule })),
  ...Object.entries(writtenRules).map(([id, rule]) => ({ kind: 'written', id, rule })),
];

function originalTextOf(kind: string, id: string): string {
  if (kind === 'checklist') return getChecklistItem(id).originalText;
  const t = topics.find((x) => x.id === id);
  if (!t) throw new Error(`없는 주제: ${id}`);
  return t.originalText;
}

describe('작성된 채점 규칙 무결성', () => {
  it('체크리스트 규칙은 규칙 작성 필요 항목에만 붙는다', () => {
    for (const id of Object.keys(checklistRules)) {
      expect(getChecklistItem(id).grading.status, id).toBe('requires_concept_rule_authoring');
    }
  });

  it('수기 규칙은 규칙 작성 필요 주제에만 붙고, 임상 보류 주제에는 붙지 않는다', () => {
    for (const id of Object.keys(writtenRules)) {
      const t = topics.find((x) => x.id === id);
      expect(t?.gradingStatus, id).toBe('requires_concept_rule_authoring');
    }
  });

  it.each(ruleCases.map((c) => [`${c.kind}:${c.id}`, c] as const))('%s', (_label, { kind, id, rule }) => {
    const original = originalTextOf(kind, id);
    const compactOriginal = compactText(original);

    // 1) 각 개념의 첫 표현은 원문에 실제로 있다 (원문에서 뽑은 개념이라는 근거)
    for (const concept of rule.requiredConcepts) {
      const first = concept.acceptedExpressions[0]!;
      expect(expressionToRegExp(first).test(compactOriginal), `${concept.label} → "${first}"가 원문에 없음`).toBe(true);
    }
    // 2) 단위는 표준 단위만
    for (const n of rule.numericConstraints) {
      expect(CANONICAL_UNITS as readonly string[], n.label).toContain(n.unit);
    }
    // 3) 원문 자체가 자기 규칙을 가장 엄격한 의미 모드로 통과한다
    const grading = kind === 'checklist' ? effectiveChecklistGrading(getChecklistItem(id)) : effectiveWrittenGrading(topics.find((t) => t.id === id)!);
    const r = gradeAnswer(original, grading, original, 'strict_semantic');
    expect(r.contradictionsFound, '반대 표현이 원문에 걸림').toEqual([]);
    expect(r.concepts.filter((c) => !c.matched).map((c) => c.label)).toEqual([]);
    expect(r.numeric.filter((n) => !n.matched).map((n) => n.label)).toEqual([]);
    expect(r.passed).toBe(true);
    // 4) 빈 답안과 무관한 답안은 통과하지 못한다
    expect(gradeAnswer('잘 모르겠습니다', grading, original, 'concept').passed).toBe(false);
  });
});

describe('원본 DB에 이미 있던 draft_rule', () => {
  const dbRuled = allItems.filter((c) => c.grading.status === 'draft_rule');
  it('37개다', () => expect(dbRuled).toHaveLength(37));
  it.each(dbRuled.map((c) => [c.id, c] as const))('%s: 원문이 자기 규칙을 통과한다', (_id, c) => {
    expect(gradeAnswer(c.originalText, c.grading, c.originalText, 'strict_semantic').passed).toBe(true);
    expect(gradeAnswer('잘 모르겠습니다', c.grading, c.originalText, 'concept').passed).toBe(false);
  });
});

describe('EMR 채점', () => {
  it('항목 이름이나 값 모양으로 필수 항목을 찾는다', () => {
    const r = gradeEmr(
      getSkill('oral'),
      '대상자명 홍길동, 약명 소화제, 용량 1정, 경구, 09:00, 서명 김간호, 대상자 반응 특이사항 없음',
    );
    expect(r.missingRequired).toEqual([]);
    expect(r.passed).toBe(true);
    expect(r.fields.find((f) => f.label === '경로')?.evidence).toBe('value_pattern');
  });

  it('빠진 필수 항목을 알려주고, 해당 시 항목은 요구하지 않는다', () => {
    const r = gradeEmr(getSkill('oral'), '약명 소화제 용량 1정');
    expect(r.passed).toBe(false);
    expect(r.missingRequired).toContain('대상자명');
    expect(r.missingRequired).not.toContain('투약 못한 이유');
  });

  it('빈 답안은 실패', () => {
    expect(gradeEmr(getSkill('iv'), '').passed).toBe(false);
  });
});
