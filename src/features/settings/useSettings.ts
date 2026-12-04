import { useMemo } from 'react';
import { useStorageRevision } from '../../hooks/useStorageRevision';
import { getCompleted, getStarred } from '../../storage/bookmarks';
import { getSettings, type AppSettings } from '../../storage/settings';

export function useSettings(): AppSettings {
  const rev = useStorageRevision();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => getSettings(), [rev]);
}

export function useStarred(): Set<string> {
  const rev = useStorageRevision();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => getStarred(), [rev]);
}

export function useCompleted(): Set<string> {
  const rev = useStorageRevision();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => getCompleted(), [rev]);
}
