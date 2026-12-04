import type { Concept, Grading, GradingMode, NumericConstraint } from '../domain/schema';
import { compactText, expressionToRegExp } from './normalize';
import { extractQuantities, satisfiesConstraint } from './numbers';

/**
 * 자유서술 채점 결과.
 * - graded: 규칙으로 채점함 (passed는 true/false)
 * - rule_pending: 채점 규칙이 아직 없음 → 절대 정답 처리하지 않고 원문과 비교해 스스로 확인하게 한다
 * - clinical_hold: 임상 안전 검토 전이라 자동 채점 보류
 * - empty: 빈 답안
 */
export type GradeStatus = 'graded' | 'rule_pending' | 'clinical_hold' | 'empty';

export interface ConceptResult {
  label: string;
  matched: boolean;
  matchedExpression: string | null;
}

export interface NumericResult {
  label: string;
  expected: string;
  matched: boolean;
  found: string | null;
}

export interface GradeResult {
  status: GradeStatus;
  mode: GradingMode;
  /** graded일 때만 true/false. 나머지는 null(판정하지 않음). */
  passed: boolean | null;
  concepts: ConceptResult[];
  numeric: NumericResult[];
  contradictionsFound: string[];
  /** near_verbatim 모드에서만 계산. 0~1 */
  verbatimSimilarity: number | null;
  /** 원문 대조용 모범답안. 항상 originalText를 그대로 넘긴다. */
  modelAnswer: string;
}

/** near_verbatim 모드 통과 기준 (글자 2-gram 유사도) */
export const NEAR_VERBATIM_THRESHOLD = 0.85;

export function hasUsableRule(g: Grading): boolean {
  return g.status === 'draft_rule' && (g.requiredConcepts.length > 0 || g.numericConstraints.length > 0);
}

function matchConcept(answerCompact: string, concept: Concept): ConceptResult {
  for (const expr of concept.acceptedExpressions) {
    if (expressionToRegExp(expr).test(answerCompact)) {
      return { label: concept.label, matched: true, matchedExpression: expr };
    }
  }
  return { label: concept.label, matched: false, matchedExpression: null };
}

function describe(c: NumericConstraint): string {
  return c.value !== undefined ? `${c.value}${c.unit}` : `${c.min}~${c.max}${c.unit}`;
}

function bigrams(s: string): Map<string, number> {
  const m = new Map<string, number>();
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2);
    m.set(g, (m.get(g) ?? 0) + 1);
  }
  return m;
}

/** 글자 2-gram Dice 계수. 띄어쓰기·문장부호 차이는 무시한다. */
export function similarity(a: string, b: string): number {
  const ca = compactText(a);
  const cb = compactText(b);
  if (ca === cb) return 1;
  if (ca.length < 2 || cb.length < 2) return 0;
  const ga = bigrams(ca);
  const gb = bigrams(cb);
  let overlap = 0;
  for (const [g, n] of ga) overlap += Math.min(n, gb.get(g) ?? 0);
  return (2 * overlap) / (ca.length - 1 + (cb.length - 1));
}

/**
 * 답안 하나를 채점한다.
 * 모드별 통과 조건:
 * - concept: 필수 개념 전부 + 수치(단위 생략 허용) + 반대 표현 없음
 * - strict_semantic: 필수 개념 전부 + 수치와 단위 모두 + 반대 표현 없음
 * - near_verbatim: strict_semantic + 원문 유사도 ≥ 0.85
 */
export function gradeAnswer(answer: string, grading: Grading, originalText: string, mode: GradingMode): GradeResult {
  const base: GradeResult = {
    status: 'graded',
    mode,
    passed: null,
    concepts: [],
    numeric: [],
    contradictionsFound: [],
    verbatimSimilarity: null,
    modelAnswer: originalText,
  };

  if (grading.status === 'hold_for_clinical_review') return { ...base, status: 'clinical_hold' };
  if (!hasUsableRule(grading)) return { ...base, status: 'rule_pending' };
  if (answer.trim() === '') return { ...base, status: 'empty', passed: false };

  const compact = compactText(answer);
  const concepts = grading.requiredConcepts.map((c) => matchConcept(compact, c));
  const contradictionsFound = grading.contradictions.filter((c) => expressionToRegExp(c).test(compact));

  const quantities = extractQuantities(answer);
  const requireUnit = mode !== 'concept';
  const numeric = grading.numericConstraints.map((c) => {
    const q = satisfiesConstraint(quantities, c, requireUnit);
    return { label: c.label, expected: describe(c), matched: q !== null, found: q?.raw ?? null };
  });

  let passed =
    concepts.every((c) => c.matched) && numeric.every((n) => n.matched) && contradictionsFound.length === 0;
  let verbatimSimilarity: number | null = null;
  if (mode === 'near_verbatim') {
    verbatimSimilarity = similarity(answer, originalText);
    passed = passed && verbatimSimilarity >= NEAR_VERBATIM_THRESHOLD;
  }

  return { ...base, passed, concepts, numeric, contradictionsFound, verbatimSimilarity };
}
