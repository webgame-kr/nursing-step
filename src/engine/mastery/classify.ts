import { getChecklistItem } from '../../repositories/database-repository';
import { domainOf, type ErrorType, type ResultRow, type StudyDomain, type StudyMode, type StudyResult } from '../learning/types';
import type { AttemptEntry, AttemptOutcome, EvidenceKind } from './types';

/**
 * 결과(StudyResult) → 시도 기록(AttemptEntry). 순수 함수.
 * - 자기평가·보기 선택·자유서술은 서로 다른 근거로 남긴다.
 * - 검토 필요·미채점·안전 보류는 pending(정답도 오답도 아님).
 */

const FREE_TEXT_MODES: ReadonlySet<StudyMode> = new Set(['full_write', 'emr_recall', 'emr_case', 'w_write', 'w_calc']);
const CUED_TEXT_MODES: ReadonlySet<StudyMode> = new Set(['blank', 'missing', 'w_blank']);
const CHOICE_MODES: ReadonlySet<StudyMode> = new Set(['next_choice', 'assemble']);

export function evidenceOf(result: Pick<StudyResult, 'mode' | 'difficulty'>, row: Pick<ResultRow, 'judgedBy'>): EvidenceKind {
  if (row.judgedBy === 'peer') return 'peer';
  if (row.judgedBy === 'self') return 'self';
  if (row.judgedBy === 'choice') return 'choice';
  if (FREE_TEXT_MODES.has(result.mode)) return 'free_text';
  // G 단계별 자유서술: 실전(목록으로 한 번에 씀)은 무힌트, 기본·심화는 단계 단서가 있다
  if (result.mode === 'step_write') return result.difficulty === 'exam' ? 'free_text' : 'cued_text';
  if (CUED_TEXT_MODES.has(result.mode)) return 'cued_text';
  if (CHOICE_MODES.has(result.mode)) return 'choice';
  return 'cued_text';
}

function isExamLike(result: Pick<StudyResult, 'difficulty' | 'examId' | 'mode'>): boolean {
  return result.difficulty === 'exam' || !!result.examId || result.mode === 'full_write';
}

export function outcomeOf(result: Pick<StudyResult, 'difficulty' | 'examId' | 'mode' | 'selfRatings'>, row: ResultRow): AttemptOutcome {
  if (row.judgedBy === 'self') {
    const r = result.selfRatings[row.itemId];
    if (!r) return 'none';
    return r === 'remembered' ? 'correct' : r === 'partial' ? 'partial' : 'wrong';
  }
  switch (row.status) {
    case 'correct':
      // 행동은 맞지만 위치가 틀리면 부분(순서 오류는 오답노트에 남긴다)
      return row.orderError ? 'partial' : 'correct';
    case 'partial':
      return 'partial';
    case 'incorrect':
    case 'missing':
      return 'wrong';
    case 'unanswered':
      // 학습 모드에서 넘긴 문제는 판정하지 않는다. 실전·시험에서 비워 낸 답은 틀린 것으로 본다
      return isExamLike(result) ? 'wrong' : 'none';
    case 'uncertain':
    case 'ungraded':
      return 'pending';
    case 'not_applicable':
      return 'none';
  }
}

function isHandHygiene(itemId: string): boolean {
  const t = getChecklistItem(itemId)?.type;
  return t === 'hand_hygiene_wash' || t === 'hand_hygiene_rub';
}

function hasUnitIssue(text: string): boolean {
  return /단위/.test(text);
}

/** 결과 행의 오류 유형. 결과를 만든 쪽이 채운 errorTypes를 우선 쓰고, 없으면 행 내용에서 추정한다 */
export function errorTypesOf(domain: StudyDomain, row: ResultRow): ErrorType[] {
  if (row.errorTypes && row.errorTypes.length > 0) return [...new Set(row.errorTypes)];
  const out = new Set<ErrorType>();
  const rs = row.ruleStatus ?? '';
  // 판정 보류(확정 오답 아님)
  if (rs === 'clinical_hold') out.add('clinical_hold');
  else if (row.status === 'ungraded' && row.judgedBy === 'auto') out.add('rule_missing');
  if (row.status === 'uncertain' || (row.reviewReason !== null && row.status !== 'correct' && row.status !== 'incorrect' && row.status !== 'missing')) {
    if (rs !== 'clinical_hold') out.add('review_uncertain');
  }
  const wrongish = row.status === 'incorrect' || row.status === 'partial' || row.status === 'missing' || row.orderError || (row.status === 'unanswered' && row.judgedBy !== 'self');

  if (!wrongish) return [...out];

  if (domain === 'checklist') {
    if (row.status === 'missing' || row.status === 'unanswered') out.add(isHandHygiene(row.itemId) ? 'cl_repeated_missing' : 'cl_missing_action');
    if (row.orderError) out.add('cl_order');
    if (row.numericErrors.length > 0) out.add(row.numericErrors.some(hasUnitIssue) ? 'cl_unit' : 'cl_numeric');
    if (row.numericErrors.some(hasUnitIssue) && row.numericErrors.some((n) => !hasUnitIssue(n))) out.add('cl_numeric');
    if (row.contradictions.length > 0) out.add('cl_contradiction');
    if (row.missingConcepts.length > 0 && (row.status === 'partial' || row.status === 'incorrect')) out.add('cl_detail_missing');
    if (row.status === 'incorrect' && out.size === 0) out.add(row.judgedBy === 'choice' ? 'cl_missing_action' : 'cl_detail_missing');
  } else if (domain === 'emr') {
    if (row.status === 'missing' || row.status === 'unanswered') out.add('emr_field_missing');
    if (row.numericErrors.length > 0) out.add('emr_dose_wrong');
    if (row.contradictions.length > 0) out.add('emr_unconfirmed');
    if (row.incorrectConcepts.length > 0) out.add('emr_value_wrong');
    if (row.missingConcepts.length > 0) out.add('emr_field_missing');
    if (out.size === 0) out.add(row.status === 'incorrect' ? 'emr_value_wrong' : 'emr_field_missing');
  } else {
    if (row.numericErrors.length > 0) out.add('w_numeric');
    if (row.contradictions.length > 0) out.add('w_detail_wrong');
    if (row.incorrectConcepts.length > 0) out.add('w_detail_wrong');
    if (row.missingConcepts.length > 0) out.add('w_concept_missing');
    if (out.size === 0) out.add(row.status === 'unanswered' || row.status === 'missing' ? 'w_concept_missing' : 'w_detail_wrong');
  }
  return [...out];
}

/** 체크리스트·EMR·수기 항목 ID에서 실습 ID */
export function skillIdOfItem(itemId: string, fallback: string | null): string | null {
  if (itemId.startsWith('emr:')) return itemId.split(':')[1] ?? fallback;
  if (itemId.startsWith('w:')) return null;
  const i = itemId.indexOf(':');
  return i > 0 ? itemId.slice(0, i) : fallback;
}

export function attemptsFromResult(result: StudyResult): AttemptEntry[] {
  const domain = domainOf(result);
  const at = new Date(result.finishedAt).getTime();
  const out: AttemptEntry[] = [];
  for (const row of result.rows) {
    const outcome = outcomeOf(result, row);
    const errorTypes = outcome === 'correct' || outcome === 'none' ? errorTypesOf(domain, row).filter((e) => e === 'review_uncertain' || e === 'rule_missing' || e === 'clinical_hold') : errorTypesOf(domain, row);
    out.push({
      id: `${result.id}#${row.key}`,
      resultId: result.id,
      rowKey: row.key,
      sessionId: result.sessionId,
      examId: result.examId ?? null,
      skillId: skillIdOfItem(row.itemId, domain === 'written' ? null : result.skillId),
      domain,
      mode: result.mode,
      difficulty: result.difficulty,
      gradingMode: result.gradingMode,
      sourceItemId: row.itemId,
      questionId: row.questionId ?? null,
      autoStatus: row.status,
      orderError: row.orderError,
      selfRating: row.judgedBy === 'self' ? (result.selfRatings[row.itemId] ?? null) : null,
      firstAttemptCorrect: row.firstAttemptCorrect,
      evidence: evidenceOf(result, row),
      outcome,
      errorTypes,
      missedConcepts: outcome === 'wrong' || outcome === 'partial' ? [...row.missingConcepts] : [],
      at: Number.isNaN(at) ? 0 : at,
      dataVersion: result.dataVersion,
      gradingRuleVersion: result.gradingRuleVersion,
    });
  }
  return out;
}

/** 사용자가 판정할 수 있는 시도: 자동 판단 불확실(검토 필요)만. 안전 보류·규칙 없음은 판정해도 정답 처리하지 않는다 */
export function canJudgeManually(a: Pick<AttemptEntry, 'outcome' | 'errorTypes' | 'autoStatus'>): boolean {
  return a.outcome === 'pending' && !a.errorTypes.includes('clinical_hold') && !a.errorTypes.includes('rule_missing');
}
