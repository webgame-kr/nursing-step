import { domainOf, type StudyDomain, type StudyMode, type StudySession } from '../engine/learning/types';
import { notifyChanged, readJSON, writeJSON } from './local-store';

/** 학습 세션 저장. 진행 중 세션은 새로고침 뒤 복원한다. 제출한 세션은 최근 것만 남긴다. */

const KEY = 'sessions';
export const MAX_FINISHED_SESSIONS = 40;

type SessionMap = Record<string, StudySession>;

/**
 * 입력 중 자동 저장은 짧게 모아서 쓴다(글자마다 세션 전체를 다시 직렬화하지 않음).
 * 읽기 전에는 항상 모아 둔 것을 먼저 쓰므로, 제출·채점·다른 화면은 최신 답을 읽는다.
 * 화면을 떠나거나 숨길 때(pagehide·visibilitychange)도 바로 쓴다.
 */
const SAVE_DELAY_MS = 400;
const pending = new Map<string, StudySession>();
let timer: ReturnType<typeof setTimeout> | null = null;

/** 모아 둔 자동 저장을 지금 쓴다. 저장소가 가득 차면 예외(모아 둔 답은 버리지 않음) */
export function flushSessions(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  if (pending.size === 0) return;
  const map = readJSON<SessionMap>(KEY, {});
  for (const s of pending.values()) map[s.id] = s;
  writeJSON(KEY, trim(map));
  pending.clear();
}

/** 자동 저장 대기 중인 답이 있는가(저장 상태 표시용) */
export function hasPendingSessionSave(): boolean {
  return pending.size > 0;
}

function all(): SessionMap {
  try {
    flushSessions();
  } catch {
    // 저장 실패: 화면 경고는 local-store 오류로 표시된다. 읽기는 모아 둔 답을 합쳐서 한다.
    const map = readJSON<SessionMap>(KEY, {});
    for (const s of pending.values()) map[s.id] = s;
    return map;
  }
  return readJSON<SessionMap>(KEY, {});
}

/** 입력 중 자동 저장(모아서 씀). 실패는 화면 경고로 알린다 */
export function saveSessionSoon(session: StudySession<unknown>): void {
  pending.set(session.id, session);
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    try {
      flushSessions();
    } catch {
      notifyChanged();
    }
  }, SAVE_DELAY_MS);
}

if (typeof window !== 'undefined') {
  const flushQuietly = () => {
    try {
      flushSessions();
    } catch {
      notifyChanged();
    }
  };
  window.addEventListener('pagehide', flushQuietly);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushQuietly();
  });
}

function trim(map: SessionMap): SessionMap {
  // 끝난 세션이 많으면 오래된 것부터 지운다(결과는 study-results에 따로 남아 있다)
  const finished = Object.values(map)
    .filter((s) => s.status !== 'in_progress')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  for (const s of finished.slice(MAX_FINISHED_SESSIONS)) delete map[s.id];
  return map;
}

export function getSession<S = unknown>(id: string): StudySession<S> | undefined {
  return all()[id] as StudySession<S> | undefined;
}

export function listSessions(): StudySession[] {
  return Object.values(all()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function saveSession(session: StudySession<unknown>): void {
  pending.delete(session.id);
  const map = all();
  map[session.id] = session;
  writeJSON(KEY, trim(map));
}

export function deleteSession(id: string): void {
  const map = all();
  delete map[id];
  writeJSON(KEY, map);
}

/** 이어서 할 수 있는 진행 중 세션(가장 최근) */
/** 이어서 할 진행 중 세션. 종합 실전시험 단계 세션(examId)은 시험 화면에서만 이어 한다 */
export function findActiveSession(skillId?: string, mode?: StudyMode, domain?: StudyDomain): StudySession | undefined {
  return listSessions().find(
    (s) => s.status === 'in_progress' && !s.examId && (!skillId || s.skillId === skillId) && (!mode || s.mode === mode) && (!domain || domainOf(s) === domain),
  );
}
