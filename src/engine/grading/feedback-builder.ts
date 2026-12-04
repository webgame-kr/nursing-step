import type { ConceptRule, GradingMode, RuleBody } from '../../schemas/grading-rule.schema';
import type { PreparedAnswer } from './normalization';
import type { Evaluation } from './rule-evaluator';
import type { Decision } from './score-calculator';
import {
  MAX_PRACTICE_SCORE,
  PRACTICE_SCORE,
  SCORE_DISCLAIMER,
  type ConceptRef,
  type ContradictionError,
  type GradingKind,
  type GradingResult,
  type GradingStatus,
  type NumericError,
  type RelationshipError,
} from './types';
import { verbatimDiff } from './verbatim';

/** 평가 사실 + 판정 → 화면·오답노트가 쓸 결과 객체 */

function ref(c: ConceptRule, matchedText?: string): ConceptRef {
  return { id: c.id, label: c.label, sourceExcerpt: c.sourceExcerpt, critical: c.critical, matchedText };
}

export interface BuildInput {
  kind: GradingKind;
  itemId: string;
  mode: GradingMode;
  prepared: PreparedAnswer;
  reference: string;
  rule: RuleBody;
  evaluation: Evaluation;
  decision: Decision;
  similarity: number;
}

export function buildResult(i: BuildInput): GradingResult {
  const ev = i.evaluation;
  const matched: ConceptRef[] = [];
  const missing: ConceptRef[] = [];
  const incorrect: ConceptRef[] = [];
  const na: ConceptRef[] = [];
  for (const c of ev.concepts) {
    if (c.outcome === 'matched') matched.push(ref(c.concept, c.hit?.text));
    else if (c.outcome === 'not_applicable') na.push(ref(c.concept));
    else if (c.outcome === 'contradicted') incorrect.push(ref(c.concept, c.hit?.text));
    else if (c.outcome === 'missing') {
      // 대체 묶음의 개념은 묶음이 충족되지 않았을 때만 누락으로 보인다
      const group = c.groupId ? ev.groups.find((g) => g.group.id === c.groupId) : undefined;
      if (group ? group.group.required && !group.met : c.effectiveRequired) missing.push(ref(c.concept));
    }
  }

  const numericErrors: NumericError[] = ev.numerics
    .filter((n) => n.outcome !== 'ok' && n.outcome !== 'not_applicable' && !(n.outcome === 'missing' && n.applicability === 'optional'))
    .map((n) => ({
      ruleId: n.rule.id,
      label: n.rule.label,
      outcome: n.outcome as NumericError['outcome'],
      expected: n.expected,
      found: n.found,
      critical: n.rule.critical,
      sourceExcerpt: n.rule.sourceExcerpt,
    }));

  const metGroupMembers = new Set(ev.groups.filter((g) => g.met).flatMap((g) => g.group.conceptIds));
  const contradictionErrors: ContradictionError[] = [
    ...ev.contradictions.map((h) => ({
      ruleId: h.rule.id,
      label: h.rule.label,
      severity: h.rule.severity,
      matchedText: h.matchedText,
      sourceExcerpt: h.rule.sourceExcerpt,
      uncertain: h.uncertain,
    })),
    ...ev.concepts
      // 충족된 대체 묶음의 구성원은 다른 구성원으로 인정됐으므로 반대 표시를 하지 않는다(점수에도 쓰지 않음)
      .filter((c) => c.outcome === 'contradicted' && !metGroupMembers.has(c.concept.id))
      .map((c) => ({
        ruleId: `concept:${c.concept.id}`,
        label: `${c.concept.label} (원문과 반대)`,
        severity: (c.concept.critical ? 'critical' : c.effectiveRequired ? 'major' : 'minor') as ContradictionError['severity'],
        matchedText: c.hit?.text ?? '',
        sourceExcerpt: c.concept.sourceExcerpt,
        uncertain: false,
        conceptId: c.concept.id,
      })),
  ];

  const relationshipErrors: RelationshipError[] = ev.relationships
    .filter((r) => r.outcome !== 'ok' && r.outcome !== 'not_applicable')
    .map((r) => ({
      ruleId: r.rule.id,
      label: r.rule.label,
      outcome: r.outcome as RelationshipError['outcome'],
      detail: r.detail,
      critical: r.rule.critical,
      sourceExcerpt: r.rule.sourceExcerpt,
    }));

  const feedback: string[] = [];
  if (matched.length > 0) feedback.push(`기억한 내용: ${matched.map((m) => m.label).join(', ')}`);
  for (const issue of i.decision.issues) feedback.push(issue.message);
  for (const c of ev.concepts) if (c.outcome === 'missing' && c.effectiveRequired && c.concept.missingFeedback) feedback.push(c.concept.missingFeedback);
  if (i.decision.status === 'partial') feedback.push('부분 정답: 핵심 행동은 맞지만 빠지거나 부정확한 세부사항이 있습니다.');
  if (i.decision.status === 'uncertain') feedback.push('자동 판단이 어려워 원문과 직접 비교해 판정해야 합니다.');
  if (missing.length + incorrect.length + numericErrors.length > 0) {
    feedback.push(`다시 볼 원문: ${[...missing, ...incorrect].map((m) => `"${m.sourceExcerpt}"`).concat(numericErrors.map((n) => `"${n.sourceExcerpt}"`)).join(', ')}`);
  }

  const status: GradingStatus = i.decision.status;
  return {
    kind: i.kind,
    itemId: i.itemId,
    status,
    mode: i.mode,
    originalAnswer: i.prepared.original,
    normalizedAnswer: i.prepared.normalized,
    referenceAnswer: i.reference,
    matchedConcepts: matched,
    missingConcepts: missing,
    incorrectConcepts: incorrect,
    notApplicableConcepts: na,
    numericErrors,
    contradictionErrors,
    relationshipErrors,
    extraStatements: ev.extraStatements,
    uncertainReasons: i.decision.uncertainReasons,
    feedback,
    practiceScore: PRACTICE_SCORE[status],
    maxPracticeScore: MAX_PRACTICE_SCORE,
    requiresManualReview: status === 'uncertain',
    conceptCoverage: ev.coverage,
    verbatimSimilarity: i.similarity,
    verbatimDiff: i.mode === 'near_verbatim' ? verbatimDiff(i.reference, i.prepared.original) : undefined,
    gradingRuleVersion: i.rule.version,
    ruleStatus: i.rule.status,
    scoreDisclaimer: SCORE_DISCLAIMER,
  };
}

/** 규칙 없이 끝나는 결과(미응답·미채점·해당 없음) */
export function emptyResult(
  kind: GradingKind,
  itemId: string,
  mode: GradingMode,
  answer: string,
  reference: string,
  status: 'unanswered' | 'ungraded' | 'not_applicable',
  rule: Pick<RuleBody, 'version' | 'status'> | null,
  reason: string,
): GradingResult {
  return {
    kind,
    itemId,
    status,
    mode,
    originalAnswer: answer,
    normalizedAnswer: answer.trim(),
    referenceAnswer: reference,
    matchedConcepts: [],
    missingConcepts: [],
    incorrectConcepts: [],
    notApplicableConcepts: [],
    numericErrors: [],
    contradictionErrors: [],
    relationshipErrors: [],
    extraStatements: [],
    uncertainReasons: [],
    feedback: [reason],
    practiceScore: PRACTICE_SCORE[status],
    maxPracticeScore: MAX_PRACTICE_SCORE,
    requiresManualReview: false,
    conceptCoverage: null,
    verbatimSimilarity: null,
    gradingRuleVersion: rule?.version ?? null,
    ruleStatus: rule?.status ?? 'not_authored',
    scoreDisclaimer: SCORE_DISCLAIMER,
  };
}
