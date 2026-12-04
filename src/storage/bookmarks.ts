import { readJSON, writeJSON } from './local-store';

/**
 * 별표와 완료 표시. 항목 ID로 저장한다(번호 문자열로 저장하지 않음).
 * 별표(중요 표시)와 완료(원문 학습에서 다 읽음)는 서로 다른 값이다.
 *
 * 별표 대상(모든 화면이 같은 저장소를 쓴다):
 * - 체크리스트 행 `oral:3-1` · EMR 기록 요소 `emr:<skillId>:<fieldId>` · 수기 주제 `w:<topicId>`
 * - 계산·변형 문제 `w:<topicId>#<questionId>` · 실습 전체 `skill:<skillId>`
 * 별표를 해제해도 오답·학습 기록은 지우지 않는다.
 */

export type StarKind = 'checklist' | 'emr' | 'written' | 'question' | 'skill';

export const STAR_KIND_LABELS: Record<StarKind, string> = {
  checklist: '체크리스트 행',
  emr: 'EMR 기록 요소',
  written: '수기 주제',
  question: '계산·변형 문제',
  skill: '실습 전체',
};

export function starKind(id: string): StarKind {
  if (id.startsWith('skill:')) return 'skill';
  if (id.startsWith('emr:')) return 'emr';
  if (id.startsWith('w:')) return id.includes('#') ? 'question' : 'written';
  return 'checklist';
}

export function starredByKind(kind: StarKind): string[] {
  return [...getStarred()].filter((id) => starKind(id) === kind);
}

const STAR = 'bookmarks.starred';
const DONE = 'bookmarks.completed';

function setOf(key: string): Set<string> {
  return new Set(readJSON<string[]>(key, []));
}

export function getStarred(): Set<string> {
  return setOf(STAR);
}
export function isStarred(itemId: string): boolean {
  return getStarred().has(itemId);
}
export function toggleStar(itemId: string): boolean {
  const s = getStarred();
  const on = !s.has(itemId);
  if (on) s.add(itemId);
  else s.delete(itemId);
  writeJSON(STAR, [...s]);
  return on;
}

export function getCompleted(): Set<string> {
  return setOf(DONE);
}
export function toggleCompleted(itemId: string): boolean {
  const s = getCompleted();
  const on = !s.has(itemId);
  if (on) s.add(itemId);
  else s.delete(itemId);
  writeJSON(DONE, [...s]);
  return on;
}
