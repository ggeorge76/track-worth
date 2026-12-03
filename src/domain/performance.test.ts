import { makeEntry, makeInvestment } from '@/test/builders';
import {
  accountPerformance,
  annualRate,
  overallGrowth,
  type Performance,
  type ToBase,
} from './performance';
import type { InvestmentEntry } from './schema';

const gold = { id: 'a', performance: { unit: 'g' } };
const plain = { id: 'a' };

/** The worked example in docs/product/account-performance.md (amounts in paise). */
const example: InvestmentEntry[] = [
  makeInvestment({ date: '2024-03-01', amountMinor: 6200000, quantity: '10' }),
  makeInvestment({ date: '2024-09-01', amountMinor: 3300000, quantity: '5' }),
  makeInvestment({ date: '2025-03-01', type: 'reward', amountMinor: undefined, quantity: '0.2' }),
  makeInvestment({ date: '2025-10-01', type: 'sold', amountMinor: 2100000, quantity: '3' }),
];
const exampleBalance = [makeEntry({ date: '2026-12-02', amountMinor: 8050000 })];

function ok(p: Performance) {
  if (p.status !== 'ok') throw new Error(`expected ok, got ${p.status}`);
  return p;
}

describe('annualRate (XIRR)', () => {
  it('finds simple yearly rates', () => {
    const rate = annualRate([
      { date: '2025-01-01', amountMinor: -10000 },
      { date: '2026-01-01', amountMinor: 11000 },
    ]);
    expect(rate).toBeCloseTo(0.1, 6);
    const loss = annualRate([
      { date: '2024-01-01', amountMinor: -10000 },
      { date: '2025-12-31', amountMinor: 8100 },
    ]);
    expect(loss).toBeCloseTo(-0.1, 2);
  });

  it('gives up rather than guessing when there is no rate', () => {
    expect(annualRate([])).toBeNull();
    expect(annualRate([{ date: '2025-01-01', amountMinor: -1 }])).toBeNull();
    // Money only ever went in: no rate makes the value zero.
    expect(
      annualRate([
        { date: '2025-01-01', amountMinor: -100 },
        { date: '2026-01-01', amountMinor: -100 },
      ]),
    ).toBeNull();
  });
});

describe('accountPerformance', () => {
  it('works through the spec example: growth counts the reward and the sale', () => {
    const p = ok(accountPerformance(gold, exampleBalance, example, '2026-12-02'));
    expect(p).toMatchObject({
      paidMinor: 9500000,
      gotBackMinor: 2100000,
      valueMinor: 8050000,
      valueDate: '2026-12-02',
      growthMinor: 650000,
      since: '2024-03-01',
    });
    expect(p.growthPercent).toBeCloseTo(6.842, 3);
    expect(p.perYear.status).toBe('ok');
    if (p.perYear.status === 'ok') expect(p.perYear.percent).toBeCloseTo(2.87, 2);
    expect(p.units).toEqual({
      boughtMicros: 15_000_000,
      heldMicros: 12_200_000,
      averageCostMinor: 633333,
      valuePerUnitMinor: 659836,
    });
  });

  it('counts interest paid out to the bank as growth', () => {
    const entries = [
      makeInvestment({ date: '2024-01-01', amountMinor: 100000 }),
      makeInvestment({ date: '2025-01-01', type: 'paid-out', amountMinor: 7000 }),
    ];
    const p = ok(
      accountPerformance(
        plain,
        [makeEntry({ date: '2025-06-01', amountMinor: 100000 })],
        entries,
        '2025-06-01',
      ),
    );
    expect(p.growthMinor).toBe(7000);
    expect(p.units).toBeUndefined();
  });

  it('shows per year only once the first entry is a year old', () => {
    const entries = [makeInvestment({ date: '2026-03-01', amountMinor: 100000 })];
    const balance = [makeEntry({ date: '2026-12-01', amountMinor: 102000 })];
    const p = ok(accountPerformance(plain, balance, entries, '2026-12-02'));
    expect(p.growthPercent).toBeCloseTo(2, 6);
    expect(p.perYear).toEqual({ status: 'too-soon', from: '2027-03-01' });
  });

  it('has no % or per year when nothing was paid (only rewards)', () => {
    const entries = [
      makeInvestment({ date: '2020-01-01', type: 'reward', amountMinor: undefined, quantity: '1' }),
    ];
    const p = ok(
      accountPerformance(
        gold,
        [makeEntry({ date: '2026-01-01', amountMinor: 500 })],
        entries,
        '2026-01-01',
      ),
    );
    expect(p.growthMinor).toBe(500);
    expect(p.growthPercent).toBeNull();
    expect(p.perYear).toEqual({ status: 'unavailable' });
    expect(p.units?.averageCostMinor).toBeNull();
  });

  it('gives no average cost unless every purchase has a quantity, and no value per unit with none held', () => {
    const entries = [
      makeInvestment({ date: '2025-01-01', amountMinor: 1000, quantity: '1' }),
      makeInvestment({ date: '2025-02-01', amountMinor: 1000 }),
      makeInvestment({ date: '2025-03-01', type: 'sold', amountMinor: 2500, quantity: '1' }),
    ];
    const p = ok(
      accountPerformance(
        gold,
        [makeEntry({ date: '2025-03-01', amountMinor: 0 })],
        entries,
        '2025-03-01',
      ),
    );
    expect(p.units).toMatchObject({
      heldMicros: 0,
      averageCostMinor: null,
      valuePerUnitMinor: null,
    });
  });

  it('says why there is no figure', () => {
    expect(accountPerformance(plain, exampleBalance, [], '2026-12-02')).toEqual({
      status: 'no-entries',
    });
    expect(accountPerformance(plain, [], example, '2026-12-02')).toMatchObject({
      status: 'no-balance',
      paidMinor: 9500000,
    });
    // The balance predates the sale, so it still includes the grams sold.
    const old = [makeEntry({ date: '2025-09-15', amountMinor: 9000000 })];
    expect(accountPerformance(gold, old, example, '2026-12-02')).toMatchObject({
      status: 'stale-balance',
      balanceDate: '2025-09-15',
      entryDate: '2025-10-01',
    });
  });

  it('uses only entries and balances up to the date, and only this account’s', () => {
    const balances = [
      makeEntry({ date: '2024-12-31', amountMinor: 9800000 }),
      ...exampleBalance,
      makeEntry({ accountId: 'b', date: '2024-12-31', amountMinor: 1 }),
    ];
    const entries = [
      ...example,
      makeInvestment({ accountId: 'b', date: '2024-06-01', amountMinor: 5 }),
    ];
    const p = ok(accountPerformance(gold, balances, entries, '2024-12-31'));
    expect(p).toMatchObject({
      paidMinor: 9500000,
      gotBackMinor: 0,
      valueMinor: 9800000,
      growthMinor: 300000,
    });
    expect(p.units?.heldMicros).toBe(15_000_000);
    expect(accountPerformance(gold, balances, entries, '2024-02-01')).toEqual({
      status: 'no-entries',
    });
  });

  it('finds the latest balance whatever order balances are stored in', () => {
    const balances = [
      makeEntry({ date: '2026-12-02', amountMinor: 8050000 }),
      makeEntry({ date: '2025-01-01', amountMinor: 1 }),
    ];
    expect(ok(accountPerformance(gold, balances, example, '2026-12-02')).valueMinor).toBe(8050000);
  });

  it('counts a sale without a quantity, and a payout, as money back only', () => {
    const entries = [
      makeInvestment({ date: '2025-01-01', amountMinor: 1000, quantity: '2' }),
      makeInvestment({ date: '2025-02-01', type: 'sold', amountMinor: 400 }),
      makeInvestment({ date: '2025-02-01', type: 'paid-out', amountMinor: 50 }),
    ];
    const p = ok(
      accountPerformance(
        gold,
        [makeEntry({ date: '2025-02-01', amountMinor: 700 })],
        entries,
        '2025-02-01',
      ),
    );
    expect(p.growthMinor).toBe(150);
    expect(p.units?.heldMicros).toBe(2_000_000);
  });

  it('has no per-year figure when everything was lost (no rate fits)', () => {
    const entries = [makeInvestment({ date: '2024-01-01', amountMinor: 1000 })];
    const p = ok(
      accountPerformance(
        plain,
        [makeEntry({ date: '2025-06-01', amountMinor: 0 })],
        entries,
        '2025-06-01',
      ),
    );
    expect(p.growthPercent).toBe(-100);
    expect(p.perYear).toEqual({ status: 'unavailable' });
  });
});

describe('amount or quantity left out (ADR-0022)', () => {
  it('never counts a reward’s value as paid, and counts free units as growth', () => {
    const entries = [
      makeInvestment({ date: '2024-01-01', amountMinor: 1000, quantity: '1' }),
      // A gift of 1 g (no amount) and a ₹200 bonus recorded with its value.
      makeInvestment({ date: '2024-06-01', amountMinor: undefined, quantity: '1' }),
      makeInvestment({ date: '2024-07-01', type: 'reward', amountMinor: 200 }),
    ];
    const p = ok(
      accountPerformance(
        gold,
        [makeEntry({ date: '2025-06-01', amountMinor: 2400 })],
        entries,
        '2025-06-01',
      ),
    );
    expect(p).toMatchObject({ paidMinor: 1000, gotBackMinor: 0, growthMinor: 1400 });
    expect(p.units).toMatchObject({
      boughtMicros: 2_000_000,
      heldMicros: 2_000_000,
      averageCostMinor: 500,
    });
  });
});

describe('overallGrowth', () => {
  const inr: ToBase = {
    base: 'INR',
    toBase: (amount, currency) => (currency === 'INR' ? amount : null),
  };
  /** 1 USD = 80 INR before 2025, 85 INR after. */
  const usdToInr: ToBase = {
    base: 'INR',
    toBase: (amount, currency, date) =>
      currency === 'INR'
        ? amount
        : currency === 'USD'
          ? Math.round(amount * (date < '2025-01-01' ? 80 : 85))
          : null,
  };
  const account = (id: string, over: object = {}) => ({
    id,
    kind: 'asset' as const,
    archived: false,
    currency: 'INR',
    performance: {},
    ...over,
  });

  it('adds up tracked accounts that have a figure, leaving the others out', () => {
    const accounts = [
      account('a'),
      account('b'),
      account('untracked', { performance: undefined }),
      account('archived', { archived: true }),
      account('loan', { kind: 'liability' }),
      account('no-balance'),
    ];
    const investments = ['a', 'b', 'untracked', 'archived', 'loan', 'no-balance'].map((id) =>
      makeInvestment({ accountId: id, date: '2024-01-01', amountMinor: 1000 }),
    );
    investments.push(
      makeInvestment({ accountId: 'a', date: '2025-06-01', type: 'sold', amountMinor: 200 }),
    );
    const balances = ['a', 'b', 'untracked', 'archived', 'loan'].map((id, i) =>
      makeEntry({ accountId: id, date: '2026-01-01', amountMinor: i === 0 ? 1500 : 900 }),
    );
    const g = overallGrowth(accounts, balances, investments, inr, '2026-01-01');
    expect(g).toMatchObject({ accounts: 2, growthMinor: 600, includesCurrencyChanges: false });
    expect(g?.growthPercent).toBeCloseTo(30, 6);
    expect(g?.perYear.status).toBe('ok');
  });

  it('converts payments at their own date’s rate and values at today’s, and says so', () => {
    const g = overallGrowth(
      [account('us', { currency: 'USD' })],
      [makeEntry({ accountId: 'us', date: '2026-01-01', amountMinor: 100 })],
      [makeInvestment({ accountId: 'us', date: '2024-06-01', amountMinor: 100 })],
      usdToInr,
      '2026-01-01',
    );
    // Paid 100 USD = 8,000 INR; worth 100 USD = 8,500 INR: the growth is all currency.
    expect(g).toMatchObject({ accounts: 1, growthMinor: 500, includesCurrencyChanges: true });
  });

  it('leaves out accounts it can’t convert, and is null when nothing counts', () => {
    const args = [
      [account('eu', { currency: 'EUR' })],
      [makeEntry({ accountId: 'eu', date: '2026-01-01', amountMinor: 100 })],
      [makeInvestment({ accountId: 'eu', date: '2024-06-01', amountMinor: 100 })],
    ] as const;
    expect(overallGrowth(...args, usdToInr, '2026-01-01')).toBeNull();
    expect(overallGrowth([], [], [], inr, '2026-01-01')).toBeNull();
  });

  it('waits a year for per year, and has none without payments or a rate', () => {
    const recent = overallGrowth(
      [account('a')],
      [makeEntry({ accountId: 'a', date: '2026-01-01', amountMinor: 1100 })],
      [makeInvestment({ accountId: 'a', date: '2025-06-01', amountMinor: 1000 })],
      inr,
      '2026-01-01',
    );
    expect(recent?.perYear).toEqual({ status: 'too-soon', from: '2026-06-01' });
    const rewardsOnly = overallGrowth(
      [account('a')],
      [makeEntry({ accountId: 'a', date: '2026-01-01', amountMinor: 50 })],
      [
        makeInvestment({
          accountId: 'a',
          date: '2020-01-01',
          type: 'reward',
          amountMinor: undefined,
          quantity: '1',
        }),
      ],
      inr,
      '2026-01-01',
    );
    expect(rewardsOnly).toMatchObject({
      growthMinor: 50,
      growthPercent: null,
      perYear: { status: 'unavailable' },
    });
    const lostAll = overallGrowth(
      [account('a')],
      [makeEntry({ accountId: 'a', date: '2026-01-01', amountMinor: 0 })],
      [makeInvestment({ accountId: 'a', date: '2024-01-01', amountMinor: 1000 })],
      inr,
      '2026-01-01',
    );
    expect(lostAll?.perYear).toEqual({ status: 'unavailable' });
  });
});
