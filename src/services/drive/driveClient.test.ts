import { createDriveClient, describeDriveError, DriveError, escapeQueryValue } from './driveClient';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

type Route = [method: string, match: RegExp, respond: (url: string, body: string) => Response];

/** Tiny fake Drive: first matching route wins; unmatched requests fail the test. */
function fakeFetch(routes: Route[]) {
  const calls: { method: string; url: string; body: string; auth: string | null }[] = [];
  const impl = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = decodeURIComponent(
      (input instanceof Request ? input.url : input.toString()).replace(/\+/g, ' '),
    );
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? init.body : '';
    calls.push({ method, url, body, auth: new Headers(init?.headers).get('Authorization') });
    const route = routes.find(([m, re]) => m === method && re.test(url));
    if (!route) throw new Error(`Unexpected request: ${method} ${url}`);
    return Promise.resolve(route[2](url, body));
  });
  return { impl, calls };
}

const client = (fetchImpl: typeof fetch) =>
  createDriveClient({ getAccessToken: () => Promise.resolve('token-123'), fetchImpl });

describe('escapeQueryValue', () => {
  it('escapes quotes and backslashes for Drive queries', () => {
    expect(escapeQueryValue("it's \\ here")).toBe("it\\'s \\\\ here");
  });
});

describe('listing', () => {
  it('lists a folder across pages, marking folders', async () => {
    const { impl, calls } = fakeFetch([
      [
        'GET',
        /pageToken=p2/,
        () =>
          json({
            files: [{ id: '3', name: '2026.json', version: '9', mimeType: 'application/json' }],
          }),
      ],
      [
        'GET',
        /'folder' in parents and trashed = false/,
        () =>
          json({
            nextPageToken: 'p2',
            files: [
              { id: '1', name: 'settings.json', version: '4', mimeType: 'application/json' },
              {
                id: '2',
                name: 'balances',
                version: '1',
                mimeType: 'application/vnd.google-apps.folder',
              },
            ],
          }),
      ],
    ]);
    const items = await client(impl).listChildren('folder');
    expect(items).toEqual([
      { id: '1', name: 'settings.json', version: '4', isFolder: false },
      { id: '2', name: 'balances', version: '1', isFolder: true },
      { id: '3', name: '2026.json', version: '9', isFolder: false },
    ]);
    expect(calls.every((c) => c.auth === 'Bearer token-123')).toBe(true);
  });

  it('finds a child by name', async () => {
    const { impl } = fakeFetch([
      [
        'GET',
        /name = 'TrackWorth' and 'root' in parents/,
        () =>
          json({
            files: [
              { id: 'f', name: 'TrackWorth', mimeType: 'application/vnd.google-apps.folder' },
            ],
          }),
      ],
      ['GET', /name = 'nope'/, () => json({ files: [] })],
    ]);
    const drive = client(impl);
    expect(await drive.findChild('root', 'TrackWorth')).toMatchObject({ id: 'f', isFolder: true });
    expect(await drive.findChild('root', 'nope')).toBeUndefined();
  });
});

describe('creating and reading', () => {
  it('creates a folder and a JSON file in a parent', async () => {
    const { impl, calls } = fakeFetch([
      [
        'POST',
        /drive\/v3\/files\?fields=/,
        () =>
          json({
            id: 'b',
            name: 'balances',
            version: '1',
            mimeType: 'application/vnd.google-apps.folder',
          }),
      ],
      [
        'POST',
        /upload\/drive\/v3\/files\?uploadType=multipart/,
        () => json({ id: 'x', name: '2026.json', version: '1' }),
      ],
    ]);
    const drive = client(impl);
    expect(await drive.createFolder('balances', 'root-id')).toMatchObject({
      id: 'b',
      isFolder: true,
    });
    expect(await drive.createJson('2026.json', 'b', { hello: 1 })).toMatchObject({
      id: 'x',
      version: '1',
    });
    expect(calls[0]?.body).toContain('"parents":["root-id"]');
    expect(calls[1]?.body).toContain('"parents":["b"]');
    expect(calls[1]?.body).toContain('"hello": 1');
  });

  it('reads JSON content', async () => {
    const { impl } = fakeFetch([['GET', /files\/x\?alt=media/, () => json({ a: 1 })]]);
    expect(await client(impl).readJson('x')).toEqual({ a: 1 });
  });

  it('maps 401 to an unauthorized DriveError', async () => {
    const { impl } = fakeFetch([['GET', /.*/, () => json({}, 401)]]);
    await expect(client(impl).readJson('x')).rejects.toMatchObject({ code: 'unauthorized' });
  });
});

describe('updating and trashing', () => {
  it('writes when the version is unchanged', async () => {
    const { impl } = fakeFetch([
      ['GET', /files\/x\?fields=version/, () => json({ version: '7' })],
      ['PATCH', /upload\/drive\/v3\/files\/x/, () => json({ version: '8' })],
    ]);
    await expect(client(impl).updateJson('x', { a: 1 }, '7')).resolves.toBe('8');
  });

  it('refuses to overwrite when another device saved first', async () => {
    const { impl, calls } = fakeFetch([
      ['GET', /files\/x\?fields=version/, () => json({ version: '9' })],
    ]);
    const error = await client(impl)
      .updateJson('x', { a: 1 }, '7')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DriveError);
    expect(error).toMatchObject({ code: 'conflict' });
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false);
  });

  it('moves a file to the trash', async () => {
    const { impl, calls } = fakeFetch([
      ['PATCH', /drive\/v3\/files\/old/, () => json({ id: 'old' })],
    ]);
    await client(impl).trash('old');
    expect(JSON.parse(calls[0]?.body ?? '{}')).toEqual({ trashed: true });
  });
});

describe('offline detection', () => {
  it('reports "offline" when no response arrives', async () => {
    const fetchImpl = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(client(fetchImpl).readJson('x')).rejects.toMatchObject({ code: 'offline' });
  });

  it('reports "offline" when the sign-in token can’t be refreshed for lack of a connection', async () => {
    const { AuthError } = await import('@/services/auth/desktopAuth');
    const drive = createDriveClient({
      getAccessToken: () => Promise.reject(new AuthError('no network', 'network')),
      fetchImpl: vi.fn(),
    });
    await expect(drive.readJson('x')).rejects.toMatchObject({ code: 'offline' });
  });

  it('passes other sign-in errors through unchanged', async () => {
    const { AuthError } = await import('@/services/auth/desktopAuth');
    const expired = new AuthError('expired', 'session-expired');
    const drive = createDriveClient({
      getAccessToken: () => Promise.reject(expired),
      fetchImpl: vi.fn(),
    });
    await expect(drive.readJson('x')).rejects.toBe(expired);
  });
});

describe('Drive error replies', () => {
  const failing = (response: () => Response) =>
    client(fakeFetch([['GET', /files\/f1/, response]]).impl).readJson('f1');

  it('keeps Google’s reason from the reply', async () => {
    const err = await failing(() =>
      json(
        { error: { code: 403, errors: [{ reason: 'storageQuotaExceeded' }], message: 'Full' } },
        403,
      ),
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DriveError);
    expect(err).toMatchObject({ code: 'http', status: 403, reason: 'storageQuotaExceeded' });
  });

  it('reads the newer reply format, and copes with no readable body', async () => {
    const newer = await failing(() =>
      json(
        {
          error: { status: 'RESOURCE_EXHAUSTED', details: [{}, { reason: 'RATE_LIMIT_EXCEEDED' }] },
        },
        429,
      ),
    ).catch((e: unknown) => e);
    expect(newer).toMatchObject({ status: 429, reason: 'RATE_LIMIT_EXCEEDED' });
    const statusOnly = await failing(() => json({ error: { status: 'UNAVAILABLE' } }, 503)).catch(
      (e: unknown) => e,
    );
    expect(statusOnly).toMatchObject({ status: 503, reason: 'UNAVAILABLE' });
    const plain = await failing(() => new Response('Bad gateway', { status: 502 })).catch(
      (e: unknown) => e,
    );
    expect(plain).toMatchObject({ code: 'http', status: 502, reason: undefined });
    const odd = await failing(() => json({ nothing: true }, 500)).catch((e: unknown) => e);
    expect(odd).toMatchObject({ status: 500, reason: undefined });
  });

  it('explains each kind of refusal with a next step and the details', () => {
    const say = (status: number, reason?: string) =>
      describeDriveError(new DriveError('x', 'http', status, reason));
    expect(say(403, 'storageQuotaExceeded')).toBe(
      'Your Google storage is full, so Google Drive won’t save TrackWorth’s files. Free up some space in Google Drive, Gmail or Photos, then try again. (403 storageQuotaExceeded)',
    );
    expect(say(429)).toMatch(/^Google Drive is busy right now.*\(429\)$/);
    expect(say(403, 'userRateLimitExceeded')).toMatch(/^Google Drive is busy/);
    expect(say(403, 'insufficientPermissions')).toMatch(
      /^TrackWorth doesn’t have access.*Sign out/,
    );
    expect(say(503)).toMatch(/^Google Drive isn’t working properly/);
    expect(say(400, 'badRequest')).toBe(
      'Google Drive turned the request down. Try again later. (400 badRequest)',
    );
    expect(describeDriveError(new DriveError('x', 'http'))).toBe(
      'Google Drive turned the request down. Try again later.',
    );
  });
});
