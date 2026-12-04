import { Check } from 'lucide-react';
import { useEffect, useSyncExternalStore } from 'react';

/**
 * 잠깐 보였다 사라지는 안내(별표 추가, 가져오기 완료 등 간단한 상태만).
 * 저장 실패·시험 오류처럼 중요한 내용은 Toast에만 맡기지 않는다(StorageErrorBanner·ErrorState 사용).
 */
interface ToastItem {
  id: number;
  text: string;
}

let items: ToastItem[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(text: string): void {
  const id = ++seq;
  items = [...items.slice(-2), { id, text }];
  emit();
  setTimeout(() => {
    items = items.filter((t) => t.id !== id);
    emit();
  }, 2600);
}

function useToasts(): ToastItem[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => items,
    () => items,
  );
}

export function ToastHost() {
  const list = useToasts();
  useEffect(() => () => void (items = []), []);
  return (
    <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 md:bottom-6">
      {list.map((t) => (
        <div key={t.id} className="anim-in flex items-center gap-2 rounded-md bg-brand-900 px-3.5 py-2 text-sm text-white">
          <Check size={15} aria-hidden />
          {t.text}
        </div>
      ))}
    </div>
  );
}
