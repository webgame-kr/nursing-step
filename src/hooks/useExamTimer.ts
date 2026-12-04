import { useEffect, useRef, useState } from 'react';
import { remainingMs } from '../engine/learning/session';

/**
 * 마감 시각 기준 타이머. 남은 시간은 매 틱마다 현재 시각으로 다시 계산한다
 * (탭이 백그라운드여서 setInterval이 늦어져도, 화면 잠금 뒤 돌아와도 맞다).
 * 시간이 다 되면 onExpire를 한 번만 부른다.
 */
export function useExamTimer(deadlineAt: string | null, active: boolean, onExpire: () => void): number | null {
  const [left, setLeft] = useState(() => remainingMs({ deadlineAt }));
  const fired = useRef(false);
  const cb = useRef(onExpire);
  cb.current = onExpire;

  useEffect(() => {
    fired.current = false;
  }, [deadlineAt]);

  useEffect(() => {
    if (!deadlineAt) {
      setLeft(null);
      return;
    }
    const tick = () => {
      const r = remainingMs({ deadlineAt });
      setLeft(r);
      if (active && r !== null && r <= 0 && !fired.current) {
        fired.current = true;
        cb.current();
      }
    };
    tick();
    const t = window.setInterval(tick, 500);
    document.addEventListener('visibilitychange', tick);
    window.addEventListener('focus', tick);
    return () => {
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', tick);
      window.removeEventListener('focus', tick);
    };
  }, [deadlineAt, active]);

  return left;
}
