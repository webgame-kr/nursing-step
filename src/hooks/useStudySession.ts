import { useCallback, useEffect, useRef, useState } from 'react';
import type { StudySession } from '../engine/learning/types';
import { getSession, saveSessionSoon } from '../storage/sessions';

/**
 * 저장된 세션을 읽고, 바꿀 때마다 자동 저장한다(짧게 모아 쓰고, 화면을 떠나거나 숨길 때·읽을 때 바로 씀).
 * 화면 상태를 먼저 바꾸므로 저장이 실패해도(저장 공간 부족) 쓴 답이 화면에서 사라지지 않는다.
 */
export function useStudySession<S>(id: string): [StudySession<S> | undefined, (fn: (s: StudySession<S>) => StudySession<S>) => void] {
  const [session, setSession] = useState<StudySession<S> | undefined>(() => getSession<S>(id));
  const ref = useRef(session);
  ref.current = session;

  useEffect(() => {
    setSession(getSession<S>(id));
  }, [id]);

  const update = useCallback((fn: (s: StudySession<S>) => StudySession<S>) => {
    const cur = ref.current;
    if (!cur) return;
    const next = { ...fn(cur), updatedAt: new Date().toISOString() };
    ref.current = next;
    setSession(next);
    saveSessionSoon(next as StudySession<unknown>);
  }, []);

  return [session, update];
}
