import type { ComponentType, ReactNode, SVGProps } from 'react';
import { FileIcon, HistoryIcon, UploadIcon } from '@/components/icons';
import { DriveError } from '@/services/drive/driveClient';
import { StoreError } from '@/services/storage/dataStore';
import { useDataFile, type LoadedDataFile } from './useDataFile';

interface Explanation {
  title: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** Shown instead of the error's own message, when there's a friendlier way to say it. */
  body?: string;
}

/** A calm title and icon for each way loading can fail (SOUL.md: plain, warm, a next step). */
function explain(error: Error): Explanation {
  // useDataFile wraps store errors in a plain Error (see loadError); the original is its cause.
  const store = [error, error.cause].find((e) => e instanceof StoreError);
  const code = store?.code;
  const drive = [error, error.cause].find((e) => e instanceof DriveError);
  if (drive?.reason && /storageQuotaExceeded|quotaExceeded/i.test(drive.reason)) {
    return { title: 'Your Google storage is full', Icon: FileIcon };
  }
  switch (code) {
    case 'newer-version':
      return {
        title: 'Time to update TrackWorth',
        Icon: UploadIcon,
        body: 'Your data was saved by a newer version of TrackWorth, so this one won’t change it. Update the app to carry on: from Google Play on Android, or with the update the app offers on your computer.',
      };
    case 'missing-file':
      return { title: 'A file is missing', Icon: FileIcon };
    case 'invalid':
      return { title: 'Your data couldn’t be read', Icon: FileIcon };
    default:
      return { title: 'Couldn’t load your data', Icon: HistoryIcon };
  }
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex min-h-[60vh] items-center justify-center px-4 py-10">{children}</div>;
}

/** Renders children once the data file has loaded; shows loading and error states otherwise. */
export function DataGate({ children }: { children: (file: LoadedDataFile) => ReactNode }) {
  const query = useDataFile();
  if (query.isPending) {
    return (
      <Centered>
        <div className="flex flex-col items-center gap-3 text-ink-muted" role="status">
          <span
            aria-hidden="true"
            className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-brand"
          />
          Loading your data…
        </div>
      </Centered>
    );
  }
  if (query.isError) {
    const { title, Icon, body } = explain(query.error);
    return (
      <Centered>
        <section
          role="alert"
          aria-labelledby="load-error-title"
          className="relative w-full max-w-md overflow-hidden rounded-3xl bg-surface p-6 text-center shadow-sm ring-1 ring-line sm:p-8"
        >
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-accent-1 via-accent-2 to-accent-3"
          />
          <span
            aria-hidden="true"
            className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand-ink"
          >
            <Icon width={28} height={28} />
          </span>
          <h1 id="load-error-title" className="mt-4 text-xl font-semibold tracking-tight">
            {title}
          </h1>
          <p className="mt-2 text-ink-soft">{body ?? query.error.message}</p>
          <p className="mt-4 rounded-xl bg-subtle px-4 py-2 text-sm text-ink-muted ring-1 ring-line">
            Your data is safe in your Google Drive.
          </p>
          <button
            type="button"
            onClick={() => {
              void query.refetch();
            }}
            disabled={query.isFetching}
            className="mt-6 w-full rounded-xl bg-brand py-3 font-medium text-white hover:bg-brand-strong disabled:opacity-60"
          >
            {query.isFetching ? 'Trying…' : 'Try again'}
          </button>
        </section>
      </Centered>
    );
  }
  return <>{children(query.data)}</>;
}
