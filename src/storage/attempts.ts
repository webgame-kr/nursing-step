import type { AttemptEntry } from '../engine/mastery/types';
import { listAttempts } from './review-items';

/** 학습 시도 기록 조회(쓰기는 review-items.ingestResult만 한다) */
export { listAttempts };

export function attemptsForItem(sourceItemId: string): AttemptEntry[] {
  return listAttempts()
    .filter((a) => a.sourceItemId === sourceItemId)
    .sort((a, b) => a.at - b.at);
}

export function attemptsForResult(resultId: string): AttemptEntry[] {
  return listAttempts().filter((a) => a.resultId === resultId);
}

export function getAttempt(id: string): AttemptEntry | undefined {
  return listAttempts().find((a) => a.id === id);
}
