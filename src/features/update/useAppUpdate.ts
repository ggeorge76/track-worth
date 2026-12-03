import { useQuery } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { checkForAppUpdate } from '@/services/update/appUpdater';
import {
  restartApp,
  UpdateCancelled,
  type AvailableUpdate,
} from '@/services/update/desktopUpdater';

/**
 * Update flow (ADR-0007; Android: ADR-0021):
 *  1. Every hour, ask whether a newer version exists: the latest GitHub Release on desktop,
 *     Google Play on Android.
 *  2. Tell the user; do nothing until they confirm.
 *  3. On confirm: download, verify signature, install, restart. On Android, Google Play's own
 *     screen does all of that, and backing out of it just closes it.
 */

export const CHECK_INTERVAL_MS = 60 * 60 * 1000;

export type UpdatePhase = 'idle' | 'installing' | 'restarting' | 'failed';

export interface AppUpdate {
  /** The newer release, unless the user chose "Later" for it. */
  update: AvailableUpdate | null;
  phase: UpdatePhase;
  /** Download progress 0..1, or null when unknown. */
  progress: number | null;
  apply: () => Promise<void>;
  dismiss: () => void;
}

export function useAppUpdate(): AppUpdate {
  const query = useQuery({
    queryKey: ['app-update'],
    queryFn: checkForAppUpdate,
    refetchInterval: CHECK_INTERVAL_MS,
    staleTime: CHECK_INTERVAL_MS,
    // Offline or GitHub unavailable: stay quiet and try again next interval.
    retry: false,
  });
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(null);
  const [phase, setPhase] = useState<UpdatePhase>('idle');
  const [progress, setProgress] = useState<number | null>(null);

  const latest = query.data ?? null;
  const update = latest && latest.version !== dismissedVersion ? latest : null;

  const apply = useCallback(async () => {
    if (!latest) return;
    setPhase('installing');
    setProgress(null);
    try {
      await latest.install(setProgress);
      setPhase('restarting');
      // Google Play restarts the app itself once the update is installed.
      if (!latest.restartsItself) await restartApp();
    } catch (err) {
      setPhase(err instanceof UpdateCancelled ? 'idle' : 'failed');
    }
  }, [latest]);

  const dismiss = useCallback(() => {
    if (latest) setDismissedVersion(latest.version);
    setPhase('idle');
  }, [latest]);

  return { update, phase, progress, apply, dismiss };
}
