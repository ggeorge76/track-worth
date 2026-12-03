import { isDesktopApp } from '@/services/platform';
import { checkForAppUpdate } from './appUpdater';
import { checkForUpdate } from './desktopUpdater';
import { checkForPlayUpdate } from './playUpdater';

vi.mock('@/services/platform', () => ({ isDesktopApp: vi.fn() }));
vi.mock('./desktopUpdater', () => ({ checkForUpdate: vi.fn() }));
vi.mock('./playUpdater', () => ({ checkForPlayUpdate: vi.fn() }));

const update = { version: '0.1.4', notes: '', install: () => Promise.resolve() };

afterEach(() => {
  vi.clearAllMocks();
});

describe('checkForAppUpdate', () => {
  it('stays quiet in a plain browser', async () => {
    vi.mocked(isDesktopApp).mockReturnValue(false);
    expect(await checkForAppUpdate()).toBeNull();
    expect(checkForPlayUpdate).not.toHaveBeenCalled();
  });

  it('asks Google Play on Android, and not GitHub', async () => {
    vi.mocked(isDesktopApp).mockReturnValue(true);
    vi.mocked(checkForPlayUpdate).mockResolvedValue({ supported: true, update });
    expect(await checkForAppUpdate()).toBe(update);
    expect(checkForUpdate).not.toHaveBeenCalled();
  });

  it('uses the GitHub updater on desktop', async () => {
    vi.mocked(isDesktopApp).mockReturnValue(true);
    vi.mocked(checkForPlayUpdate).mockResolvedValue({ supported: false, update: null });
    vi.mocked(checkForUpdate).mockResolvedValue(update);
    expect(await checkForAppUpdate()).toBe(update);
  });
});
