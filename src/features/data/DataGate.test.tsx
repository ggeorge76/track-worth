import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthContext, type AuthContextValue } from '@/features/auth/authContext';
import { workspace } from '@/services/cache/workspace';
import { DriveError } from '@/services/drive/driveClient';
import { StoreError } from '@/services/storage/dataStore';
import { makeAccount, makeFile } from '@/test/builders';
import { emptySnapshot, fakeStore } from '@/test/mockStore';
import { DataGate } from './DataGate';

// vi.mock is hoisted above imports, so load the helper inside the factory.
vi.mock('@/services/storage/dataStore', async (importOriginal) =>
  (await import('@/test/mockStore')).mockStoreModule(importOriginal),
);

const auth: AuthContextValue = {
  state: { status: 'signed-in', user: { name: 'Test', email: 't@example.com' } },
  signIn: vi.fn(),
  signOut: vi.fn(() => Promise.resolve()),
  getAccessToken: () => Promise.resolve('token'),
};

function renderGate() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <AuthContext value={auth}>
        <DataGate>{({ data }) => <p>Loaded {data.accounts.length} accounts</p>}</DataGate>
      </AuthContext>
    </QueryClientProvider>,
  );
}

afterEach(async () => {
  vi.clearAllMocks();
  await workspace.clear();
});

describe('DataGate', () => {
  it('explains a newer version kindly, says the data is safe, and can try again', async () => {
    const user = userEvent.setup();
    fakeStore.load.mockRejectedValueOnce(
      new StoreError('Your data was saved by a newer version of TrackWorth.', 'newer-version'),
    );
    renderGate();
    expect(
      await screen.findByRole('heading', { name: 'Time to update TrackWorth' }),
    ).toBeInTheDocument();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/from Google Play on Android/);
    expect(alert).toHaveTextContent('Your data is safe in your Google Drive.');

    fakeStore.load.mockResolvedValueOnce({
      data: makeFile({ accounts: [makeAccount()] }),
      snapshot: emptySnapshot,
    });
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Loaded 1 accounts')).toBeInTheDocument();
  });

  it('shows the store’s own message for other problems, with a fitting title', async () => {
    fakeStore.load.mockRejectedValueOnce(
      new StoreError(
        'A file is missing from your TrackWorth folder (accounts.json).',
        'missing-file',
      ),
    );
    renderGate();
    expect(await screen.findByRole('heading', { name: 'A file is missing' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('(accounts.json)');
  });

  it('says plainly when Google storage is full (Drive refused to save)', async () => {
    fakeStore.load.mockRejectedValueOnce(
      new DriveError('Drive request failed (403)', 'http', 403, 'storageQuotaExceeded'),
    );
    renderGate();
    expect(
      await screen.findByRole('heading', { name: 'Your Google storage is full' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(
      /Free up some space in Google Drive, Gmail or Photos.*\(403 storageQuotaExceeded\)/,
    );
    expect(screen.getByRole('alert')).not.toHaveTextContent('internet');
  });

  it('has a general title for anything unexpected', async () => {
    fakeStore.load.mockRejectedValueOnce(new Error('Something odd happened.'));
    renderGate();
    expect(
      await screen.findByRole('heading', { name: 'Couldn’t load your data' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Something odd happened.');
  });

  it('shows a loading state first', () => {
    fakeStore.load.mockReturnValueOnce(new Promise(() => undefined));
    renderGate();
    expect(screen.getByRole('status')).toHaveTextContent('Loading your data…');
  });
});
