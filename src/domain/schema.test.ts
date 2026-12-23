import v1Fixture from './__fixtures__/data-file-v1.json';
import v4Fixture from './__fixtures__/data-file-v4.json';
import v5Fixture from './__fixtures__/data-file-v5.json';
import { createEmptyDataFile, parseDataFile, SCHEMA_VERSION } from './schema';
import { makeAccount, makeEntry, makeFile, makeInvestment } from '@/test/builders';

const valid = () =>
  makeFile({
    accounts: [makeAccount({ id: 'a1', name: 'Savings 🏦', tag: '💰 Emergency' })],
    balances: [makeEntry({ accountId: 'a1', date: '2026-01-01', amountMinor: 123456 })],
  });

const roundTrip = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

describe('parseDataFile (current version)', () => {
  it('accepts a valid file, including emoji in names and tags', () => {
    const file = valid();
    expect(parseDataFile(roundTrip(file))).toEqual({ ok: true, data: file });
  });

  it('rejects files written by a newer version instead of stripping unknown data', () => {
    expect(parseDataFile({ ...valid(), schemaVersion: SCHEMA_VERSION + 1 })).toEqual({
      ok: false,
      reason: 'newer-version',
      schemaVersion: SCHEMA_VERSION + 1,
    });
  });

  it.each([
    ['non-integer money', { amountMinor: 12.5 }],
    ['an unknown account', { accountId: 'nope' }],
  ])('rejects a balance with %s', (_label, over) => {
    const file = valid();
    file.balances = [makeEntry({ accountId: 'a1', ...over })];
    expect(parseDataFile(roundTrip(file)).ok).toBe(false);
  });

  it('rejects two balances for the same account on the same day', () => {
    const file = valid();
    file.balances.push(makeEntry({ accountId: 'a1', date: '2026-01-01', amountMinor: 1 }));
    const result = parseDataFile(roundTrip(file));
    expect(result).toMatchObject({ ok: false, reason: 'invalid' });
  });

  it.each([0, 6, 2.5])('rejects liquidity %s', (liquidity) => {
    const file = valid();
    file.accounts = [makeAccount({ id: 'a1', liquidity })];
    expect(parseDataFile(roundTrip(file)).ok).toBe(false);
  });

  it('rejects garbage', () => {
    expect(parseDataFile('nope').ok).toBe(false);
    expect(parseDataFile(null).ok).toBe(false);
    expect(parseDataFile({ schemaVersion: 2 }).ok).toBe(false);
  });
});

describe('migration from v1', () => {
  const result = parseDataFile(v1Fixture);
  if (!result.ok) throw new Error(`fixture failed to migrate: ${JSON.stringify(result)}`);
  const { data } = result;

  it('reports the version it migrated from', () => {
    expect(result.migratedFrom).toBe(1);
    expect(data.schemaVersion).toBe(SCHEMA_VERSION);
  });

  it('turns categories into tags and adds a liquidity rating', () => {
    expect(data.accounts.map((a) => [a.name, a.tag, a.liquidity])).toEqual([
      ['Everyday Checking 💳', 'Cash', 5],
      ['Car loan', 'Debt', 2],
    ]);
    expect(data.accounts[0]?.note).toBe('Main account');
  });

  it('makes liability balances negative and keeps zero as zero', () => {
    const loan = data.balances.filter((b) => b.accountId === 'acc-loan');
    expect(loan.map((b) => b.amountMinor).sort((a, b) => a - b)).toEqual([-800000, 0]);
    expect(Object.is(loan.find((b) => b.date === '2026-01-31')?.amountMinor, -0)).toBe(false);
  });

  it('keeps only the latest-recorded entry when a day had several', () => {
    const feb = data.balances.filter((b) => b.accountId === 'acc-bank' && b.date === '2026-02-28');
    expect(feb).toHaveLength(1);
    expect(feb[0]?.amountMinor).toBe(120000);
  });

  it('adds default settings with an April financial year', () => {
    expect(data.settings).toEqual({ financialYearStartMonth: 4, customTags: [] });
  });

  it('rejects a v1 file that is itself invalid', () => {
    expect(parseDataFile({ ...v1Fixture, accounts: 'nope' }).ok).toBe(false);
  });
});

describe('migration from v3', () => {
  it('adds an empty net-worth history', () => {
    const current = valid();
    const v3: Record<string, unknown> = { ...current, schemaVersion: 3 };
    delete v3.netWorthHistory;
    expect(parseDataFile(roundTrip(v3))).toEqual({ ok: true, data: current, migratedFrom: 3 });
  });
});

describe('migration from v5 (ADR-0022)', () => {
  it('loads a v5 file unchanged', () => {
    const result = parseDataFile(v5Fixture);
    if (!result.ok) throw new Error(`fixture failed to migrate: ${JSON.stringify(result)}`);
    expect(result.migratedFrom).toBe(5);
    expect({ ...result.data, schemaVersion: 5 }).toEqual(v5Fixture);
  });

  it('rejects a v5 file that is itself invalid', () => {
    const [first] = v5Fixture.investments;
    const bad = { ...v5Fixture, investments: [{ ...first, quantity: undefined }] };
    expect(parseDataFile(bad)).toMatchObject({ ok: false, reason: 'invalid' });
  });
});

describe('migration from v4 (ADR-0020)', () => {
  it('loads a v4 file unchanged, with no investment entries and no tracked accounts', () => {
    const result = parseDataFile(v4Fixture);
    if (!result.ok) throw new Error(`fixture failed to migrate: ${JSON.stringify(result)}`);
    expect(result.migratedFrom).toBe(4);
    expect(result.data.schemaVersion).toBe(SCHEMA_VERSION);
    expect(result.data.investments).toEqual([]);
    expect(result.data.accounts.map((a) => a.performance)).toEqual([undefined, undefined]);
    // Everything else is carried over as it was.
    expect({ ...result.data, schemaVersion: 4, investments: undefined }).toEqual({
      ...v4Fixture,
      investments: undefined,
    });
  });

  it('rejects a v4 file that is itself invalid', () => {
    expect(parseDataFile({ ...v4Fixture, accounts: 'nope' })).toMatchObject({
      ok: false,
      reason: 'invalid',
    });
  });
});

describe('investment entries (ADR-0020)', () => {
  const file = (investments: unknown[], accounts = [makeAccount({ id: 'a' })]) =>
    parseDataFile(roundTrip({ ...makeFile({ accounts }), investments }));

  it('accepts each kind, with amounts and quantities as stored', () => {
    const result = file([
      makeInvestment({ id: '1', type: 'invested', amountMinor: 6200000, quantity: '10' }),
      makeInvestment({ id: '2', type: 'reward', amountMinor: undefined, quantity: '0.15' }),
      makeInvestment({ id: '3', type: 'sold', amountMinor: 2100000, quantity: '3.000001' }),
      makeInvestment({ id: '4', type: 'paid-out', amountMinor: 420000, note: 'FD interest' }),
    ]);
    expect(result.ok).toBe(true);
  });

  it('needs an amount, a quantity, or both, for every kind (ADR-0022)', () => {
    const accepts = (entry: object) => {
      expect(file([entry]).ok).toBe(true);
    };
    const rejects = (entry: object) => {
      expect(file([entry]).ok).toBe(false);
    };
    for (const type of ['invested', 'sold', 'paid-out', 'reward'] as const) {
      accepts(makeInvestment({ type, amountMinor: 500 }));
      accepts(makeInvestment({ type, amountMinor: undefined, quantity: '1' }));
      accepts(makeInvestment({ type, amountMinor: 500, quantity: '1' }));
      rejects(makeInvestment({ type, amountMinor: undefined }));
    }
    rejects(makeInvestment({ amountMinor: 0 }));
    rejects(makeInvestment({ amountMinor: -5 }));
    rejects(makeInvestment({ amountMinor: 1.5 }));
  });

  it('accepts only positive quantities with up to 6 decimals', () => {
    for (const quantity of ['0', '0.000', '-1', '1.1234567', '1e3', '12,5', '1234567890', ' 1']) {
      expect(file([makeInvestment({ quantity })]).ok, quantity).toBe(false);
    }
    expect(file([makeInvestment({ quantity: '0.000001' })]).ok).toBe(true);
    expect(file([makeInvestment({ quantity: '999999999.999999' })]).ok).toBe(true);
  });

  it('rejects duplicate ids and entries without an account', () => {
    expect(file([makeInvestment({ id: 'x' }), makeInvestment({ id: 'x' })]).ok).toBe(false);
    expect(file([makeInvestment({ accountId: 'gone' })]).ok).toBe(false);
  });

  it('keeps an account’s performance settings', () => {
    const result = file([], [makeAccount({ id: 'a', performance: { unit: 'g' } })]);
    expect(result.ok && result.data.accounts[0]?.performance).toEqual({ unit: 'g' });
    expect(file([], [makeAccount({ performance: { unit: 'a-very-long-unit' } })]).ok).toBe(false);
  });
});

describe('earlier net-worth history', () => {
  it('rejects two totals for the same currency and month', () => {
    const point = { date: '2020-01-31', amountMinor: 1, currency: 'USD' };
    const file = { ...valid(), netWorthHistory: [point, { ...point, amountMinor: 2 }] };
    expect(parseDataFile(roundTrip(file))).toMatchObject({ ok: false, reason: 'invalid' });
    const twoCurrencies = { ...valid(), netWorthHistory: [point, { ...point, currency: 'EUR' }] };
    expect(parseDataFile(roundTrip(twoCurrencies)).ok).toBe(true);
  });
});

describe('createEmptyDataFile', () => {
  it('round-trips through the parser', () => {
    const empty = createEmptyDataFile('EUR', new Date('2026-05-01T00:00:00Z'));
    expect(parseDataFile(roundTrip(empty))).toEqual({ ok: true, data: empty });
  });
});

describe('integrity checks', () => {
  it('rejects duplicate account ids and duplicate balance ids', () => {
    const dupAccounts = valid();
    dupAccounts.accounts.push(makeAccount({ id: 'a1', name: 'Again' }));
    expect(parseDataFile(roundTrip(dupAccounts)).ok).toBe(false);

    const dupEntries = valid();
    const first = dupEntries.balances[0];
    if (!first) throw new Error('fixture');
    dupEntries.balances.push({ ...first, date: '2026-02-01' });
    expect(parseDataFile(roundTrip(dupEntries)).ok).toBe(false);
  });

  it('keeps the latest-recorded entry regardless of order in a v1 file', () => {
    const v1 = structuredClone(v1Fixture);
    v1.balances.reverse(); // the newer same-day entry now comes first
    const result = parseDataFile(v1);
    if (!result.ok) throw new Error('migration failed');
    const feb = result.data.balances.find(
      (b) => b.accountId === 'acc-bank' && b.date === '2026-02-28',
    );
    expect(feb?.amountMinor).toBe(120000);
  });
});
