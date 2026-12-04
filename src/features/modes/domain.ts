import { hrefOf, type Route } from '../../app/useHashRoute';
import { domainOf, MODE_INFO, WRITTEN_SCOPE_ID, type StudyMode, type StudyDomain } from '../../engine/learning';
import { getSkillById } from '../../repositories/database-repository';

/**
 * 영역(체크리스트·EMR·수기)에 따라 달라지는 화면 문구·이동 경로.
 * 세션·결과 화면은 영역을 직접 분기하지 않고 이 함수를 쓴다.
 */

export function scopeName(skillId: string): string {
  if (skillId === WRITTEN_SCOPE_ID) return '수기 시험';
  return getSkillById(skillId)?.name ?? skillId;
}

export function sessionTitle(x: { skillId: string; mode: StudyMode; domain?: StudyDomain }): string {
  const domain = domainOf(x);
  const name = scopeName(x.skillId);
  const label = MODE_INFO[x.mode].label;
  if (domain === 'written' && x.skillId !== WRITTEN_SCOPE_ID) return `수기 · ${name} · ${label}`;
  return `${name} · ${label}`;
}

/** 세션 "나가기"·결과 "돌아가기" 경로 */
export function backRoute(x: { skillId: string; mode: StudyMode; domain?: StudyDomain; examId?: string | null }): Route {
  if (x.examId) return { page: 'mock', examId: x.examId };
  switch (domainOf(x)) {
    case 'emr':
      return { page: 'emr', skillId: x.skillId };
    case 'written':
      return { page: 'writtenExam' };
    default:
      return { page: 'learn', skillId: x.skillId };
  }
}

export function backHref(x: Parameters<typeof backRoute>[0]): string {
  return hrefOf(backRoute(x));
}
