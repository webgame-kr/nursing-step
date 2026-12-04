import { getStarred, toggleStar } from '../../storage/bookmarks';

/** 별표 추가(이미 별표면 그대로). 별표는 공통 저장소에서 관리한다 */
export function addStars(ids: string[]): void {
  const on = getStarred();
  for (const id of new Set(ids)) if (!on.has(id)) toggleStar(id);
}
