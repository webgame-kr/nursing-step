import { useSyncExternalStore } from 'react';
import { getRevision, subscribe } from '../storage/local-store';

/** 저장소가 바뀌면 다시 그린다(같은 탭·다른 탭 모두) */
export function useStorageRevision(): number {
  return useSyncExternalStore(subscribe, getRevision, getRevision);
}
