import { invoke } from '@tauri-apps/api/core';
import { z } from 'zod';
import { UpdateCancelled, type AvailableUpdate } from './desktopUpdater';

/**
 * Android updates through Google Play's in-app update API (ADR-0021), via the app's Rust commands
 * (the webview never talks to Play directly). Play decides whether a newer version is available
 * to this user and installs it with its own screen, which restarts the app.
 */

const statusSchema = z.object({
  /** False on desktop, and for copies Play didn't install (e.g. debug builds). */
  supported: z.boolean(),
  version: z.string().nullable(),
});

const errorSchema = z.object({ code: z.string(), message: z.string() });

export interface PlayUpdateCheck {
  supported: boolean;
  update: AvailableUpdate | null;
}

async function install(): Promise<void> {
  try {
    await invoke('play_update_start');
  } catch (err) {
    const parsed = errorSchema.safeParse(err);
    if (parsed.success && parsed.data.code === 'cancelled') throw new UpdateCancelled();
    throw new Error(parsed.success ? parsed.data.message : 'The update couldn’t be installed.', {
      cause: err,
    });
  }
}

export async function checkForPlayUpdate(): Promise<PlayUpdateCheck> {
  const status = statusSchema.parse(await invoke('play_update_check'));
  return {
    supported: status.supported,
    update: status.version
      ? { version: status.version, notes: '', install, restartsItself: true }
      : null,
  };
}
