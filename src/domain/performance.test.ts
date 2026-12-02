import { makeEntry, makeInvestment } from '@/test/builders';
import { accountPerformance, annualRate, type Performance } from './performance';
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
