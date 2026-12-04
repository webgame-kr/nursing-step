import type { ErrorType, StudyDomain } from '../../engine/learning';
import { isDue, masteryClass, notReviewedSinceWrong, type MasteryClass, type MasterySettings, type ReviewItem } from '../../engine/mastery';
import { getChecklistItem } from '../../repositories/database-repository';

/** 오답노트 거르기·정렬(순수 함수) */

export interface NotebookFilter {
  skillId: string; // '' = 전체
  domain: StudyDomain | '';
  errorType: ErrorType | '';
  recentDays: number; // 0 = 전체
  repeatedOnly: boolean;
  notReviewedOnly: boolean;
  dueOnly: boolean;
  starredOnly: boolean;
  mastery: MasteryClass | '';
  query: string;
}

export const EMPTY_FILTER: NotebookFilter = {
  skillId: '',
  domain: '',
  errorType: '',
  recentDays: 0,
  repeatedOnly: false,
  notReviewedOnly: false,
  dueOnly: false,
  starredOnly: false,
  mastery: '',
  query: '',
};

export type NotebookSort = 'recent' | 'count' | 'mastery' | 'source' | 'next_review';

export const SORT_LABELS: Record<NotebookSort, string> = {
  recent: '최근 오답 순',
  count: '누적 오답 횟수 순',
  mastery: '낮은 숙련도 순',
  source: '원본 순서',
  next_review: '복습 예정일 순',
};

const DAY = 86_400_000;

export function applyFilter(
  items: readonly ReviewItem[],
  f: NotebookFilter,
  ctx: { now: number; settings: MasterySettings; starred: ReadonlySet<string>; titleOf: (i: ReviewItem) => string },
): ReviewItem[] {
  const q = f.query.trim();
  return items.filter((i) => {
    if (f.skillId && i.skillId !== f.skillId) return false;
    if (f.domain && i.domain !== f.domain) return false;
    if (f.errorType && !i.errorTypes.includes(f.errorType)) return false;
    if (f.recentDays > 0 && (i.lastIncorrectAt ?? 0) < ctx.now - f.recentDays * DAY) return false;
    if (f.repeatedOnly && i.incorrectCount + i.partialCount < 2) return false;
    if (f.notReviewedOnly && !notReviewedSinceWrong(i)) return false;
    if (f.dueOnly && !isDue(i, ctx.now)) return false;
    if (f.starredOnly && !ctx.starred.has(i.sourceItemId)) return false;
    if (f.mastery && masteryClass(i, ctx.settings, ctx.now) !== f.mastery) return false;
    if (q && !ctx.titleOf(i).includes(q)) return false;
    return true;
  });
}

const DOMAIN_ORDER: Record<StudyDomain, number> = { checklist: 0, emr: 1, written: 2 };

export function sortItems(items: readonly ReviewItem[], sort: NotebookSort): ReviewItem[] {
  const arr = [...items];
  switch (sort) {
    case 'recent':
      return arr.sort((a, b) => (b.lastIncorrectAt ?? 0) - (a.lastIncorrectAt ?? 0));
    case 'count':
      return arr.sort((a, b) => b.incorrectCount + b.partialCount - (a.incorrectCount + a.partialCount) || (b.lastIncorrectAt ?? 0) - (a.lastIncorrectAt ?? 0));
    case 'mastery':
      return arr.sort((a, b) => (a.masteryScore ?? -1) - (b.masteryScore ?? -1));
    case 'next_review':
      return arr.sort((a, b) => (a.nextReviewAt ?? Infinity) - (b.nextReviewAt ?? Infinity));
    case 'source':
      return arr.sort(
        (a, b) =>
          DOMAIN_ORDER[a.domain] - DOMAIN_ORDER[b.domain] ||
          (a.skillId ?? '').localeCompare(b.skillId ?? '') ||
          (getChecklistItem(a.sourceItemId)?.order ?? 0) - (getChecklistItem(b.sourceItemId)?.order ?? 0) ||
          a.sourceItemId.localeCompare(b.sourceItemId),
      );
  }
}
