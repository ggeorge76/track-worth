import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Routes } from '@/app/Routes';
import { localIsoDate } from '@/domain/dates';
import { makeAccount, makeEntry, makeFile, makeInvestment } from '@/test/builders';
import { renderWithData } from '@/test/renderWithData';

// vi.mock is hoisted above imports, so load the helper inside the factory.
vi.mock('@/services/storage/dataStore', async (importOriginal) =>
  (await import('@/test/mockStore')).mockStoreModule(importOriginal),
);

const daysAgo = (n: number) => localIsoDate(new Date(Date.now() - n * 86_400_000));

/** Gold +20% over two years; a fund −10% over four months; a savings account not tracked. */
const data = makeFile({
  baseCurrency: 'INR',
  accounts: [
    makeAccount({
      id: 'gold',
      name: 'Gold',
      tag: 'Real Assets',
      currency: 'INR',
      performance: { unit: 'g' },
    }),
    makeAccount({ id: 'fund', name: 'Fund', tag: 'Equity', currency: 'INR', performance: {} }),
    makeAccount({ id: 'bank', name: 'Bank', tag: 'Cash', currency: 'INR' }),
  ],
  balances: [
    makeEntry({ accountId: 'gold', date: daysAgo(1), amountMinor: 120000 }),
    makeEntry({ accountId: 'fund', date: daysAgo(1), amountMinor: 90000 }),
    makeEntry({ accountId: 'bank', date: daysAgo(1), amountMinor: 50000 }),
  ],
  investments: [
    makeInvestment({ accountId: 'gold', date: daysAgo(731), amountMinor: 100000, quantity: '10' }),
    makeInvestment({ accountId: 'fund', date: daysAgo(120), amountMinor: 100000 }),
  ],
});

const open = () => {
  window.history.replaceState({ idx: 0 }, '', '#/');
  return renderWithData(<Routes />, data);
};
const row = (name: string) => screen.getByRole('link', { name: new RegExp(`^${name}`) });

describe('growth on the start page (ADR-0020)', () => {
  it('shows each tracked account’s growth and the overall growth', () => {
    open();
    expect(within(row('Gold')).getByLabelText('Growth +20%')).toHaveTextContent('+20%');
    expect(within(row('Fund')).getByLabelText('Growth -10%')).toHaveTextContent('-10%');
    expect(within(row('Bank')).queryByLabelText(/^Growth/)).not.toBeInTheDocument();
    const card = screen.getByRole('region', { name: /Net worth/ });
    expect(within(card).getByLabelText('Growth +5%')).toBeInTheDocument();
    expect(card).toHaveTextContent('· 2 accounts');
  });

  it('switches the whole list to per year, and remembers it', async () => {
    const user = userEvent.setup();
    const { unmount } = open();
    await user.click(screen.getByRole('radio', { name: 'Per year' }));
    expect(within(row('Gold')).getByLabelText(/^Growth \+9\.\d% a year$/)).toHaveTextContent('/yr');
    // The fund is only four months old: no yearly figure yet, here or overall.
    expect(within(row('Fund')).queryByLabelText(/^Growth/)).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('trackworth.accountList') ?? '{}')).toMatchObject({
      growth: 'per-year',
    });
    unmount();
    open();
    expect(screen.getByRole('radio', { name: 'Per year' })).toBeChecked();
  });

  it('follows the filter, and disappears when no tracked account is in view', async () => {
    const user = userEvent.setup();
    open();
    await user.click(screen.getByRole('button', { name: /Filter/ }));
    await user.click(screen.getByRole('button', { name: 'Real Assets' }));
    await user.click(screen.getByRole('button', { name: 'Close' }));
    const card = screen.getByRole('region', { name: /Net worth/ });
    expect(within(card).getByLabelText('Growth +20%')).toBeInTheDocument();
    expect(card).toHaveTextContent('· 1 account');

    await user.click(screen.getByRole('button', { name: /Filter/ }));
    await user.click(screen.getByRole('button', { name: 'Real Assets' }));
    await user.click(screen.getByRole('button', { name: 'Cash' }));
    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('radiogroup', { name: 'Show growth' })).not.toBeInTheDocument();
  });
});
