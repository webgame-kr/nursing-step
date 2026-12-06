import { useEffect, useState } from 'react';
import { ALL_MODES, type StudyMode } from '../engine/learning/types';

/**
 * 해시 경로. 정적 호스팅에서도 새로고침이 깨지지 않는다.
 * 사용자 화면: #/ · #/sites · #/learn · #/learn/<skill> · #/learn/<skill>/<mode> · #/session/<id> · #/result/<id>
 *             #/emr · #/emr/<skill> · #/emr-compare · #/written-exam · #/written-exam/<topic>
 *             #/exam · #/mock/<examId> · #/mock-result/<examId> · #/peer · #/wrong · #/records · #/settings
 * 개발자 메뉴: #/dev · #/dev/overview · #/dev/skills/<skill> · #/dev/written/<topic> · #/dev/review · #/dev/grading
 */
export type Route =
  | { page: 'home' }
  | { page: 'learn'; skillId?: string; mode?: StudyMode }
  | { page: 'session'; sessionId: string }
  | { page: 'result'; resultId: string }
  | { page: 'exam' }
  /** STEP 4 EMR 홈·실습별 EMR */
  | { page: 'emr'; skillId?: string }
  /** STEP 4 실습별 EMR 비교(실전시험 중 접근 불가) */
  | { page: 'emrCompare' }
  /** STEP 5 수기 시험 홈·주제 */
  | { page: 'writtenExam'; topicId?: string }
  /** STEP 6 종합 실전시험 진행(집중 화면) */
  | { page: 'mock'; examId: string }
  /** STEP 6 종합 실전시험 결과 */
  | { page: 'mockResult'; examId: string }
  /** STEP 6 실제 술기 자가·동료 평가(수기 시험과 별개) */
  | { page: 'peer' }
  | { page: 'wrong' }
  | { page: 'records' }
  /** 실습별 주사부위 정리(원문 모음, 시험 중 접근 불가) */
  | { page: 'sites' }
  | { page: 'settings' }
  | { page: 'dev' }
  | { page: 'overview' }
  | { page: 'skills'; skillId?: string }
  | { page: 'written'; topicId?: string }
  | { page: 'review' }
  | { page: 'grading' }
  /** 없는 주소: 홈으로 몰래 보내지 않고 안내한다 */
  | { page: 'notFound'; path: string };

const MODES: readonly string[] = ALL_MODES;

function devRoute(parts: string[]): Route {
  const [page, id] = parts;
  switch (page) {
    case 'overview':
      return { page: 'overview' };
    case 'skills':
      return { page: 'skills', skillId: id };
    case 'written':
      return { page: 'written', topicId: id };
    case 'review':
      return { page: 'review' };
    case 'grading':
      return { page: 'grading' };
    default:
      return { page: 'dev' };
  }
}

export function parseHash(hash: string): Route {
  const parts = hash
    .replace(/^#\/?/, '')
    .split('/')
    .filter(Boolean)
    .map((p) => decodeURIComponent(p));
  const [page, a, b] = parts;
  switch (page) {
    case 'learn':
      return { page: 'learn', skillId: a, mode: b && MODES.includes(b) ? (b as StudyMode) : undefined };
    case 'session':
      return a ? { page: 'session', sessionId: a } : { page: 'home' };
    case 'result':
      return a ? { page: 'result', resultId: a } : { page: 'records' };
    case 'exam':
      return { page: 'exam' };
    case 'emr':
      return { page: 'emr', skillId: a };
    case 'emr-compare':
      return { page: 'emrCompare' };
    case 'written-exam':
      return { page: 'writtenExam', topicId: a };
    case 'mock':
      return a ? { page: 'mock', examId: a } : { page: 'exam' };
    case 'mock-result':
      return a ? { page: 'mockResult', examId: a } : { page: 'exam' };
    case 'peer':
      return { page: 'peer' };
    case 'wrong':
      return { page: 'wrong' };
    case 'records':
      return { page: 'records' };
    case 'sites':
      return { page: 'sites' };
    case 'settings':
      return { page: 'settings' };
    case 'dev':
      return devRoute(parts.slice(1));
    // STEP 1·2 주소 호환(개발자 화면으로)
    case 'skills':
    case 'written':
    case 'review':
    case 'grading':
      return devRoute(parts);
    case undefined:
    case '':
      return { page: 'home' };
    default:
      return { page: 'notFound', path: parts.join('/') };
  }
}

const enc = encodeURIComponent;

export function hrefOf(route: Route): string {
  switch (route.page) {
    case 'home':
      return '#/';
    case 'learn':
      return route.skillId ? `#/learn/${enc(route.skillId)}${route.mode ? `/${route.mode}` : ''}` : '#/learn';
    case 'session':
      return `#/session/${enc(route.sessionId)}`;
    case 'result':
      return `#/result/${enc(route.resultId)}`;
    case 'emr':
      return route.skillId ? `#/emr/${enc(route.skillId)}` : '#/emr';
    case 'emrCompare':
      return '#/emr-compare';
    case 'writtenExam':
      return route.topicId ? `#/written-exam/${enc(route.topicId)}` : '#/written-exam';
    case 'mock':
      return `#/mock/${enc(route.examId)}`;
    case 'mockResult':
      return `#/mock-result/${enc(route.examId)}`;
    case 'peer':
      return '#/peer';
    case 'exam':
    case 'wrong':
    case 'records':
    case 'sites':
    case 'settings':
    case 'dev':
      return `#/${route.page}`;
    case 'overview':
      return '#/dev/overview';
    case 'skills':
      return route.skillId ? `#/dev/skills/${enc(route.skillId)}` : '#/dev/skills';
    case 'written':
      return route.topicId ? `#/dev/written/${enc(route.topicId)}` : '#/dev/written';
    case 'review':
      return '#/dev/review';
    case 'grading':
      return '#/dev/grading';
    case 'notFound':
      return `#/${route.path}`;
  }
}

export function navigate(route: Route): void {
  window.location.hash = hrefOf(route).slice(1);
}

export const DEV_PAGES: ReadonlySet<Route['page']> = new Set(['dev', 'overview', 'skills', 'written', 'review', 'grading']);

export function useHashRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
