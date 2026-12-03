import { invoke } from '@tauri-apps/api/core';
import { UpdateCancelled } from './desktopUpdater';
import { checkForPlayUpdate } from './playUpdater';

vi.mock('@tauri-apps/api/core', () => ({ invoke: vi.fn() }));

afterEach(() => {
  vi.clearAllMocks();
});

describe('checkForPlayUpdate (ADR-0021)', () => {
  it('offers the version Play has, which installs through Play and restarts by itself', async () => {
    vi.mocked(invoke).mockResolvedValueOnce({ supported: true, version: '0.1.4' });
    const result = await checkForPlayUpdate();
    expect(result.supported).toBe(true);
    expect(result.update).toMatchObject({ version: '0.1.4', restartsItself: true });
    vi.mocked(invoke).mockResolvedValueOnce(null);
    await result.update?.install();
    expect(invoke).toHaveBeenLastCalledWith('play_update_start');
  });

  it('has nothing to offer when up to date or not supported', async () => {
    vi.mocked(invoke).mockResolvedValueOnce({ supported: true, version: null });
    expect(await checkForPlayUpdate()).toEqual({ supported: true, update: null });
    vi.mocked(invoke).mockResolvedValueOnce({ supported: false, version: null });
    expect(await checkForPlayUpdate()).toEqual({ supported: false, update: null });
  });

  it('refuses an unexpected answer from Rust', async () => {
    vi.mocked(invoke).mockResolvedValueOnce({ available: 'yes' });
    await expect(checkForPlayUpdate()).rejects.toThrow();
  });

  it('tells a cancel apart from a failure', async () => {
    vi.mocked(invoke).mockResolvedValueOnce({ supported: true, version: '0.1.4' });
    const { update } = await checkForPlayUpdate();
    vi.mocked(invoke).mockRejectedValueOnce({
      code: 'cancelled',
      message: 'The update was cancelled.',
    });
    await expect(update?.install()).rejects.toBeInstanceOf(UpdateCancelled);
    vi.mocked(invoke).mockRejectedValueOnce({ code: 'failed', message: 'Play said no.' });
    await expect(update?.install()).rejects.toThrow('Play said no.');
    vi.mocked(invoke).mockRejectedValueOnce('something odd');
    await expect(update?.install()).rejects.toThrow('The update couldn’t be installed.');
  });
});
