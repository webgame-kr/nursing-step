import { attemptsFromResult } from '../engine/mastery/classify';
import { applyAttempt, isDue, isInNotebook, rebuildItems } from '../engine/mastery/mastery';
import type { AttemptEntry, ManualJudgment, ReviewItem } from '../engine/mastery/types';
import type { StudyResult } from '../engine/learning/types';
import { readJSON, writeJSON } from './local-store';
import { getMasterySettings } from './mastery-settings';
import { ensureMigrated } from './migrations';

/**
 * 학습 시도 기록(attempts)과 오답노트 항목(review.items).
 * - 시도는 결과 행마다 하나. ID = `${resultId}#${rowKey}`라 같은 결과를 두 번 넣어도 한 번만 기록된다.
 * - 오답노트 항목은 원본 항목 ID 하나에 하나(반복 손위생은 ID가 달라 각각 남는다). 같은 오류가 반복되면 항목을 새로 만들지 않고 시도를 덧붙인다.
 * - 첫 오답 기록은 지우지 않는다(정답을 맞혀도 firstIncorrectAt·incorrectCount 유지).
 * - 사용자 판정(manual judgments)은 자동 판정과 따로 저장한다.
 */

const ATTEMPTS = 'attempts';
const ITEMS = 'review.items';
const JUDGMENTS = 'review.judgments';

export function listAttempts(): AttemptEntry[] {
  ensureMigrated();
  return readJSON<AttemptEntry[]>(ATTEMPTS, []);
}

export function listJudgments(): ManualJudgment[] {
  ensureMigrated();
  return readJSON<ManualJudgment[]>(JUDGMENTS, []);
}

export function getReviewItemMap(): Record<string, ReviewItem> {
  ensureMigrated();
  return readJSON<Record<string, ReviewItem>>(ITEMS, {});
}

export function getReviewItems(): ReviewItem[] {
  return Object.values(getReviewItemMap());
}

/** 오답노트에 오른 항목(확정 오답·부분·순서 오류가 한 번이라도 있었던 항목) */
export function getNotebookItems(): ReviewItem[] {
  return getReviewItems().filter(isInNotebook);
}

/** 오늘 복습할 오답노트 항목 */
export function getDueReviews(now: number = Date.now()): ReviewItem[] {
  return getNotebookItems().filter((i) => isDue(i, now));
}

/**
 * 결과를 시도 기록·오답노트에 반영(결과 저장 직후 호출). 이미 넣은 시도는 건너뛴다.
 * 반환: 새로 넣은 시도 수
 */
export function ingestResult(result: StudyResult): number {
  const attempts = readJSON<AttemptEntry[]>(ATTEMPTS, []);
  const known = new Set(attempts.map((a) => a.id));
  const fresh = attemptsFromResult(result).filter((a) => !known.has(a.id));
  if (fresh.length === 0) return 0;
  const settings = getMasterySettings();
  const judgments = new Map(readJSON<ManualJudgment[]>(JUDGMENTS, []).map((j) => [j.attemptId, j]));
  const items = readJSON<Record<string, ReviewItem>>(ITEMS, {});
  const lastAt = attempts.reduce((m, a) => Math.max(m, a.at), 0);
  const outOfOrder = fresh.some((a) => a.at < lastAt);
  const all = [...attempts, ...fresh];
  const nextItems = outOfOrder ? rebuildItems(all, settings, [...judgments.values()]) : { ...items };
  if (!outOfOrder) for (const a of fresh) nextItems[a.sourceItemId] = applyAttempt(nextItems[a.sourceItemId], a, settings, judgments.get(a.id));
  writeJSON(ATTEMPTS, all);
  writeJSON(ITEMS, nextItems);
  return fresh.length;
}

/** 시도 전체를 다시 계산(설정 변경·사용자 판정·가져오기·초기화 뒤) */
export function rebuildReviewItems(): void {
  const items = rebuildItems(readJSON<AttemptEntry[]>(ATTEMPTS, []), getMasterySettings(), readJSON<ManualJudgment[]>(JUDGMENTS, []));
  writeJSON(ITEMS, items);
}

/** 검토 필요 답안에 사용자 판정을 남긴다. 안전 보류·규칙 없음 답안은 판정할 수 없다 */
export function saveJudgment(attemptId: string, verdict: ManualJudgment['verdict'], canJudge: (a: AttemptEntry) => boolean, now: number = Date.now()): string | null {
  const a = readJSON<AttemptEntry[]>(ATTEMPTS, []).find((x) => x.id === attemptId);
  if (!a) return '시도 기록을 찾을 수 없습니다.';
  if (!canJudge(a)) return '이 답안은 사용자 판정으로 바꿀 수 없습니다(임상 안전 검토 보류 또는 채점 규칙 없음).';
  const list = readJSON<ManualJudgment[]>(JUDGMENTS, []).filter((j) => j.attemptId !== attemptId);
  list.push({ attemptId, verdict, at: now });
  writeJSON(JUDGMENTS, list);
  rebuildReviewItems();
  return null;
}

export function removeJudgment(attemptId: string): void {
  writeJSON(
    JUDGMENTS,
    readJSON<ManualJudgment[]>(JUDGMENTS, []).filter((j) => j.attemptId !== attemptId),
  );
  rebuildReviewItems();
}
