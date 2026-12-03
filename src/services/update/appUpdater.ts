import { isDesktopApp } from '@/services/platform';
import { checkForUpdate, type AvailableUpdate } from './desktopUpdater';
import { checkForPlayUpdate } from './playUpdater';

/**
 * Is a newer TrackWorth available? Android asks Google Play (ADR-0021); everywhere else the
 * desktop updater reads the latest GitHub Release (ADR-0007). Null when up to date, or in a
 * plain browser.
 */
export async function checkForAppUpdate(): Promise<AvailableUpdate | null> {
  if (!isDesktopApp()) return null;
  const play = await checkForPlayUpdate();
  if (play.supported) return play.update;
  return checkForUpdate();
}
