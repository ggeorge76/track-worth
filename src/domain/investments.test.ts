import { idSequence, makeAccount, makeEntry, makeFile, makeInvestment, NOW } from '@/test/builders';
import { deleteAccount } from './accounts';
import {
  accountInvestments,
  addInvestment,
  deleteInvestment,
  restoreInvestment,
  setPerformanceTracking,
  updateInvestment,
} from './investments';

const opts = () => ({ now: NOW, newId: idSequence('inv') });
const file = makeFile({
  accounts: [makeAccount({ id: 'a' }), makeAccount({ id: 'b', name: 'B' })],
});

describe('setPerformanceTracking', () => {
  it('turns tracking on with or without a unit, and off again keeping the entries', () => {
    const withUnit = setPerformanceTracking(file, 'a', { unit: ' g ' });
    expect(withUnit.accounts[0]?.performance).toEqual({ unit: 'g' });
    expect(setPerformanceTracking(file, 'a', { unit: '  ' }).accounts[0]?.performance).toEqual({});
    expect(setPerformanceTracking(file, 'a', {}).accounts[0]?.performance).toEqual({});

    const withEntry = addInvestment(
      withUnit,
      { accountId: 'a', date: '2026-01-01', type: 'invested', amountMinor: 5 },
      opts(),
    );
    const off = setPerformanceTracking(withEntry, 'a', null);
    expect(off.accounts[0]).not.toHaveProperty('performance');
    expect(off.investments).toHaveLength(1);
    expect(off.accounts[1]).toEqual(file.accounts[1]);
  });

  it('rejects unknown accounts', () => {
    expect(() => setPerformanceTracking(file, 'x', {})).toThrow();
  });
});

describe('investment entries', () => {
  it('adds entries, keeping only the fields that apply', () => {
    let data = addInvestment(
      file,
      {
        accountId: 'a',
        date: '2026-02-01',
        type: 'invested',
        amountMinor: 6200000,
        quantity: '10',
        note: ' first ',
      },
      opts(),
    );
    data = addInvestment(
      data,
      {
        accountId: 'a',
        date: '2026-03-01',
        type: 'reward',
        amountMinor: 999,
        quantity: '0.15',
        note: '  ',
      },
      { now: NOW, newId: () => 'r' },
    );
    expect(data.investments).toEqual([
      {
        id: 'inv-1',
        accountId: 'a',
        date: '2026-02-01',
        type: 'invested',
        amountMinor: 6200000,
        quantity: '10',
        note: 'first',
        recordedAt: NOW.toISOString(),
      },
      {
        id: 'r',
        accountId: 'a',
        date: '2026-03-01',
        type: 'reward',
        amountMinor: 999,
        quantity: '0.15',
        recordedAt: NOW.toISOString(),
      },
    ]);
  });

  it('leaves out an amount of 0, and allows either amount or quantity alone (ADR-0022)', () => {
    let data = addInvestment(
      file,
      { accountId: 'a', date: '2026-02-01', type: 'invested', amountMinor: 0, quantity: '1' },
      { now: NOW, newId: () => 'gift' },
    );
    data = addInvestment(
      data,
      { accountId: 'a', date: '2026-02-02', type: 'reward', amountMinor: 10000 },
      { now: NOW, newId: () => 'bonus' },
    );
    expect(data.investments.find((e) => e.id === 'gift')).not.toHaveProperty('amountMinor');
    expect(data.investments.find((e) => e.id === 'bonus')).toMatchObject({ amountMinor: 10000 });
    expect(data.investments.find((e) => e.id === 'bonus')).not.toHaveProperty('quantity');
    expect(() =>
      addInvestment(
        file,
        { accountId: 'a', date: '2026-02-03', type: 'sold', amountMinor: 0 },
        opts(),
      ),
    ).toThrow();
  });

  it('rejects invalid entries and unknown accounts', () => {
    expect(() =>
      addInvestment(
        file,
        { accountId: 'x', date: '2026-01-01', type: 'sold', amountMinor: 1 },
        opts(),
      ),
    ).toThrow();
    expect(() =>
      addInvestment(file, { accountId: 'a', date: '2026-01-01', type: 'sold' }, opts()),
    ).toThrow();
    expect(() =>
      addInvestment(file, { accountId: 'a', date: '2026-01-01', type: 'reward' }, opts()),
    ).toThrow();
  });

  it('updates an entry in place, keeping its id and account', () => {
    const other = makeInvestment({ id: 'other', accountId: 'a' });
    const data = makeFile({
      ...file,
      investments: [makeInvestment({ id: 'i', accountId: 'b', note: 'old' }), other],
    });
    const later = new Date('2026-12-01T00:00:00.000Z');
    const updated = updateInvestment(
      data,
      'i',
      { date: '2026-04-01', type: 'sold', amountMinor: 700 },
      { now: later },
    );
    expect(updated.investments).toEqual([
      {
        id: 'i',
        accountId: 'b',
        date: '2026-04-01',
        type: 'sold',
        amountMinor: 700,
        recordedAt: later.toISOString(),
      },
      other,
    ]);
    expect(() =>
      updateInvestment(
        data,
        'nope',
        { date: '2026-04-01', type: 'sold', amountMinor: 1 },
        { now: later },
      ),
    ).toThrow();
  });

  it('deletes and restores entries', () => {
    const entry = makeInvestment({ id: 'i' });
    const data = makeFile({ ...file, investments: [entry] });
    const deleted = deleteInvestment(data, 'i');
    expect(deleted.investments).toEqual([]);
    expect(restoreInvestment(deleted, entry).investments).toEqual([entry]);
    expect(restoreInvestment(data, entry)).toBe(data);
    expect(restoreInvestment({ ...deleted, accounts: [] }, entry).investments).toEqual([]);
    expect(() => deleteInvestment(data, 'nope')).toThrow();
  });

  it('lists an account’s entries newest first', () => {
    const investments = [
      makeInvestment({ id: '1', date: '2026-01-01' }),
      makeInvestment({ id: '2', date: '2026-03-01', accountId: 'b' }),
      makeInvestment({ id: '3', date: '2026-02-01', recordedAt: '2026-02-01T08:00:00.000Z' }),
      makeInvestment({ id: '4', date: '2026-02-01', recordedAt: '2026-02-01T09:00:00.000Z' }),
    ];
    expect(accountInvestments(investments, 'a').map((e) => e.id)).toEqual(['4', '3', '1']);
  });

  it('are deleted with their account', () => {
    const data = makeFile({
      ...file,
      balances: [makeEntry({ accountId: 'a' })],
      investments: [
        makeInvestment({ id: 'x', accountId: 'a' }),
        makeInvestment({ id: 'y', accountId: 'b' }),
      ],
    });
    expect(deleteAccount(data, 'a').investments.map((e) => e.id)).toEqual(['y']);
  });
});
