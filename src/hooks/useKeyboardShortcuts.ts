import { useEffect, useRef } from 'react';

/**
 * 키보드 단축키. 입력창(input·textarea·select·contenteditable) 안에서는 동작하지 않는다.
 * 한글 조합 중(IME composition)에는 동작하지 않는다. Ctrl+Enter(제출)만 입력창 안에서도 동작한다.
 */
export type ShortcutMap = Partial<Record<string, (e: KeyboardEvent) => void>>;

export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as { tagName?: unknown; isContentEditable?: unknown } | null;
  if (!el || typeof el.tagName !== 'string') return false;
  const tag = el.tagName.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
}

/** 이벤트 → 키 이름("1", "Space", "ArrowLeft", "Ctrl+Enter", "Escape") */
export function keyName(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey'>): string {
  const base = e.key === ' ' ? 'Space' : e.key;
  return (e.ctrlKey || e.metaKey) && base === 'Enter' ? 'Ctrl+Enter' : base;
}

export function shouldHandle(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'isComposing' | 'keyCode' | 'target'>): boolean {
  if (e.isComposing || e.keyCode === 229) return false;
  const name = keyName(e);
  if (name === 'Ctrl+Enter' || name === 'Escape') return true;
  if (e.ctrlKey || e.metaKey || e.altKey) return false;
  return !isTypingTarget(e.target);
}

export function useKeyboardShortcuts(map: ShortcutMap, enabled = true): void {
  const ref = useRef(map);
  ref.current = map;
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (!shouldHandle(e)) return;
      const fn = ref.current[keyName(e)];
      if (fn) {
        e.preventDefault();
        fn(e);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled]);
}
