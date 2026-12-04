import type { StudyDomain } from '../learning/types';
import type { AttemptEntry, AttemptOutcome, EvidenceKind, ManualJudgment, MasteryClass, MasterySettings, ReviewItem } from './types';

/**
 * 숙련도·복습 일정. 웹 학습용 지표(학교 공식 평가 아님). 계산식은 docs/MASTERY_RULES.md.
 *
 * 점수(0~100): 판정마다 목표값(정답 100 · 부분 50 · 오답 0) 쪽으로
 *   score ← score + learningRate × weight(근거) × (목표 − score)
 * 첫 판정 전에는 null(미학습). pending(검토 필요·미채점·보류)과 none은 점수를 바꾸지 않는다.
 *
 * 복습 간격: intervalsDays[step]일 뒤(그날 0시 기준).
 *   오답 → step 0(당일) · 부분 → step − 1 · 정답 → step + 1
 *   무힌트 자유서술이 아닌 정답은 nonFreeTextMaxStep까지만 올라간다.
 */

const DAY = 86_400_000;

export function startOfDay(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function emptyReviewItem(sourceItemId: string, domain: StudyDomain, skillId: string | null): ReviewItem {
  return {
    id: sourceItemId,
    skillId,
    domain,
    sourceItemId,
    errorTypes: [],
    errorTypeCounts: {},
    conceptMisses: {},
    firstIncorrectAt: null,
    lastIncorrectAt: null,
    lastAttemptAt: null,
    lastCorrectAt: null,
    incorrectCount: 0,
    partialCount: 0,
    correctCount: 0,
    pendingCount: 0,
    consecutiveCorrectCount: 0,
    freeTextStreak: 0,
    peer: { correct: 0, partial: 0, wrong: 0 },
    masteryScore: null,
    intervalStep: 0,
    nextReviewAt: null,
    lastOutcome: null,
    attemptIds: [],
    lastWrongAttemptId: null,
  };
}

/** 사용자 판정이 있으면 그 판정(근거는 자기평가로 낮춘다), 없으면 자동 판정 */
export function effectiveOutcome(a: AttemptEntry, judgment?: ManualJudgment): { outcome: AttemptOutcome; evidence: EvidenceKind } {
  if (judgment && a.outcome === 'pending') return { outcome: judgment.verdict, evidence: 'self' };
  return { outcome: a.outcome, evidence: a.evidence };
}

/** 시도 하나를 항목에 반영한 새 항목(입력은 바꾸지 않는다). 같은 시도 ID는 다시 반영하지 않는다 */
export function applyAttempt(item: ReviewItem | undefined, a: AttemptEntry, settings: MasterySettings, judgment?: ManualJudgment): ReviewItem {
  const base = item ?? emptyReviewItem(a.sourceItemId, a.domain, a.skillId);
  if (base.attemptIds.includes(a.id)) return base;
  const next: ReviewItem = {
    ...base,
    errorTypes: [...base.errorTypes],
    errorTypeCounts: { ...base.errorTypeCounts },
    conceptMisses: { ...base.conceptMisses },
    peer: { ...base.peer },
    attemptIds: [...base.attemptIds, a.id],
    lastAttemptAt: Math.max(base.lastAttemptAt ?? 0, a.at),
  };
  if (next.skillId === null && a.skillId !== null) next.skillId = a.skillId;
  for (const e of a.errorTypes) {
    if (!next.errorTypes.includes(e)) next.errorTypes.push(e);
    next.errorTypeCounts[e] = (next.errorTypeCounts[e] ?? 0) + 1;
  }
  for (const c of a.missedConcepts) next.conceptMisses[c] = (next.conceptMisses[c] ?? 0) + 1;

  const { outcome, evidence } = effectiveOutcome(a, judgment);

  // 실제 술기 평가는 따로 센다(웹이 관찰한 것 아님). 가중치가 0이면 숙련도에 반영하지 않는다
  if (evidence === 'peer') {
    if (outcome === 'correct') next.peer.correct++;
    else if (outcome === 'partial') next.peer.partial++;
    else if (outcome === 'wrong') next.peer.wrong++;
    if (settings.weights.peer <= 0) return next;
  }

  if (outcome === 'pending') {
    next.pendingCount++;
    return next;
  }
  if (outcome === 'none') return next;

  next.lastOutcome = outcome;
  const w = settings.weights[evidence] ?? 0;
  const target = outcome === 'correct' ? 100 : outcome === 'partial' ? 50 : 0;
  const prev = next.masteryScore ?? 0;
  if (w > 0) next.masteryScore = Math.round((prev + settings.learningRate * w * (target - prev)) * 10) / 10;

  const last = settings.intervalsDays.length - 1;
  if (outcome === 'correct') {
    next.correctCount++;
    next.consecutiveCorrectCount++;
    next.freeTextStreak = evidence === 'free_text' ? next.freeTextStreak + 1 : next.freeTextStreak;
    next.lastCorrectAt = a.at;
    const cap = evidence === 'free_text' ? last : Math.min(last, settings.nonFreeTextMaxStep);
    // 정답은 간격을 줄이지 않는다. 무힌트 자유서술이 아닌 정답은 cap 단계까지만 올린다
    if (next.intervalStep < cap) next.intervalStep++;
  } else if (outcome === 'partial') {
    next.partialCount++;
    next.consecutiveCorrectCount = 0;
    next.freeTextStreak = 0;
    next.intervalStep = Math.max(0, next.intervalStep - 1);
  } else {
    next.incorrectCount++;
    next.consecutiveCorrectCount = 0;
    next.freeTextStreak = 0;
    next.intervalStep = 0;
    next.firstIncorrectAt = next.firstIncorrectAt ?? a.at;
    next.lastIncorrectAt = Math.max(next.lastIncorrectAt ?? 0, a.at);
    next.lastWrongAttemptId = a.id;
  }
  if (outcome === 'partial') {
    next.lastWrongAttemptId = a.id;
    next.lastIncorrectAt = Math.max(next.lastIncorrectAt ?? 0, a.at);
    next.firstIncorrectAt = next.firstIncorrectAt ?? a.at;
  }
  const days = settings.intervalsDays[Math.min(next.intervalStep, last)] ?? 0;
  next.nextReviewAt = days === 0 ? a.at : startOfDay(a.at) + days * DAY;
  return next;
}

/** 시도 전체를 시간 순으로 다시 계산(설정 변경·사용자 판정·가져오기 뒤). 결정적이다 */
export function rebuildItems(attempts: readonly AttemptEntry[], settings: MasterySettings, judgments: readonly ManualJudgment[] = []): Record<string, ReviewItem> {
  const jm = new Map(judgments.map((j) => [j.attemptId, j]));
  const sorted = [...attempts].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  const items: Record<string, ReviewItem> = {};
  for (const a of sorted) items[a.sourceItemId] = applyAttempt(items[a.sourceItemId], a, settings, jm.get(a.id));
  return items;
}

export function isDue(item: Pick<ReviewItem, 'nextReviewAt'>, now: number): boolean {
  return item.nextReviewAt !== null && item.nextReviewAt <= now;
}

/** 숙련도 분류. 한 번 맞혔다고 숙달이 되지 않는다(무힌트 연속 정답 + 점수 필요) */
export function masteryClass(item: ReviewItem | undefined, settings: MasterySettings, now: number): MasteryClass {
  if (!item || item.masteryScore === null || item.lastOutcome === null) return 'unlearned';
  const score = item.masteryScore;
  if (item.lastOutcome === 'wrong' || score < settings.weakScore) return 'weak';
  if (isDue(item, now)) return 'due';
  if (item.freeTextStreak >= settings.masteredFreeTextStreak && score >= settings.masteredScore) return 'mastered';
  if (score >= settings.stableScore && item.consecutiveCorrectCount >= settings.stableStreak) return 'stable';
  return 'learning';
}

/** 오답노트에 오르는 항목: 확정 오답·부분·순서 오류 기록이 있는 항목(검토 필요만 있는 항목은 따로) */
export function isInNotebook(item: ReviewItem): boolean {
  return item.incorrectCount + item.partialCount > 0 || item.peer.wrong + item.peer.partial > 0;
}

/** 아직 복습하지 않음: 마지막 오답 이후 시도가 없다 */
export function notReviewedSinceWrong(item: ReviewItem): boolean {
  return item.lastIncorrectAt !== null && (item.lastAttemptAt ?? 0) <= item.lastIncorrectAt;
}
