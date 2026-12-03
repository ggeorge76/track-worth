import { openUrl } from '@tauri-apps/plugin-opener';
import { releaseNotesUrl } from '@/config';
import { useAppUpdate } from './useAppUpdate';

/** Non-blocking banner offering a new release. Nothing changes until the user confirms. */
export function UpdatePrompt() {
  const { update, phase, progress, apply, dismiss } = useAppUpdate();

  if (!update) return null;

  const busy = phase === 'installing' || phase === 'restarting';
  const viaPlay = update.restartsItself === true;
  const status =
    phase === 'installing'
      ? viaPlay
        ? 'Opening Google Play…'
        : progress === null
          ? 'Downloading…'
          : `Downloading… ${Math.round(progress * 100)}%`
      : phase === 'restarting'
        ? viaPlay
          ? 'Installing with Google Play…'
          : 'Restarting…'
        : null;

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-label="Update available"
      className="fixed inset-x-4 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-40 sm:bottom-4 mx-auto max-w-md space-y-3 rounded-lg bg-slate-900 p-4 text-white shadow-lg"
    >
      <p>
        TrackWorth {update.version} is available.{' '}
        <button
          type="button"
          className="underline"
          onClick={() => void openUrl(releaseNotesUrl(update.version))}
        >
          What’s new
        </button>
      </p>
      {status && <p className="text-sm text-ink-faint">{status}</p>}
      {phase === 'failed' && (
        <p role="alert" className="text-sm text-amber-300">
          The update couldn’t be installed. Please try again later.
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          className="px-3 py-1 text-ink-faint disabled:opacity-60"
          onClick={dismiss}
          disabled={busy}
        >
          Later
        </button>
        <button
          type="button"
          className="rounded bg-brand px-3 py-1 font-medium disabled:opacity-60"
          onClick={() => void apply()}
          disabled={busy}
        >
          {phase === 'failed' ? 'Try again' : viaPlay ? 'Update' : 'Update and restart'}
        </button>
      </div>
    </div>
  );
}
