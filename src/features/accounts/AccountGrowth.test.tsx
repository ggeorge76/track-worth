import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Routes } from '@/app/Routes';
import { addYears, localIsoDate } from '@/domain/dates';
import type { DataFile } from '@/domain/schema';
import { makeAccount, makeEntry, makeFile, makeInvestment } from '@/test/builders';
import { dataIn, renderWithData } from '@/test/renderWithData';

// vi.mock is hoisted above imports, so load the helper inside the factory.
vi.mock('@/services/storage/dataStore', async (importOriginal) =>
  (await import('@/test/mockStore')).mockStoreModule(importOriginal),
);

const today = localIsoDate();
const daysAgo = (n: number) => localIsoDate(new Date(Date.now() - n * 86_400_000));

const untracked = makeFile({
  baseCurrency: 'INR',
  accounts: [
    makeAccount({ id: 'gold', name: 'Digital gold', currency: 'INR' }),
    makeAccount({ id: 'loan', name: 'Car loan', kind: 'liability', currency: 'INR' }),
  ],
  balances: [makeEntry({ accountId: 'gold', date: daysAgo(2), amountMinor: 8050000 })],
});

/** The spec's worked example, ending two days ago. */
const tracked: DataFile = {
  ...untracked,
  accounts: untracked.accounts.map((a) =>
    a.id === 'gold' ? { ...a, performance: { unit: 'g' } } : a,
  ),
  investments: [
    makeInvestment({
      id: 'i1',
      accountId: 'gold',
      date: addYears(daysAgo(2), -2),
      amountMinor: 6200000,
      quantity: '10',
    }),
    makeInvestment({
      id: 'i2',
      accountId: 'gold',
      date: daysAgo(500),
      amountMinor: 3300000,
      quantity: '5',
    }),
    makeInvestment({
      id: 'i3',
      accountId: 'gold',
      date: daysAgo(300),
      type: 'reward',
      amountMinor: undefined,
      quantity: '0.2',
    }),
    makeInvestment({
      id: 'i4',
      accountId: 'gold',
      date: daysAgo(100),
      type: 'sold',
      amountMinor: 2100000,
      quantity: '3',
    }),
  ],
};

const open = (id: string, data: DataFile) => {
  window.history.replaceState({ idx: 1 }, '', `#/accounts/${id}`);
  return renderWithData(<Routes />, data);
};

afterEach(() => {
  vi.clearAllMocks();
});

describe('growth on the account page (ADR-0020)', () => {
  it('is offered for assets only, and turns on with a unit', async () => {
    const user = userEvent.setup();
    open('loan', untracked).unmount();
    expect(screen.queryByRole('button', { name: 'Track growth…' })).not.toBeInTheDocument();

    const { client } = open('gold', untracked);
    expect(screen.queryByRole('heading', { name: 'Growth' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Track growth…' }));
    const dialog = screen.getByRole('dialog', { name: 'Track growth' });
    await user.click(within(dialog).getByRole('button', { name: 'g' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(dataIn(client)?.accounts[0]?.performance).toEqual({ unit: 'g' });
    });
    expect(screen.getByRole('heading', { name: 'Growth' })).toBeInTheDocument();
    expect(screen.getByText(/Add what you’ve invested/)).toBeInTheDocument();
  });

  it('shows growth, per year, the money behind it and the grams', () => {
    open('gold', tracked);
    const card = screen.getByRole('region', { name: 'Growth' });
    expect(card).toHaveTextContent('+₹6,500.00');
    expect(card).toHaveTextContent('+6.8% total');
    expect(card).toHaveTextContent(/\+\d+(\.\d)?% a year/);
    expect(card).toHaveTextContent(/Since /);
    // Each figure in its own labelled tile: label (dt) → value (dd).
    const figure = (label: string) =>
      within(card).getByText(label, { selector: 'dt' }).nextElementSibling?.textContent;
    expect(figure('Paid')).toBe('₹95,000.00');
    expect(figure('Worth now')).toBe('₹80,500.00');
    expect(figure('Got back')).toBe('₹21,000.00');
    expect(figure('Holding')).toBe('12.2 g');
    expect(figure('Avg cost per g')).toBe('₹6,333.33');
    expect(figure('Now per g')).toBe('₹6,598.36');
    const list = screen.getByRole('region', { name: 'Investments' });
    expect(within(list).getAllByRole('button', { name: /^Edit / })).toHaveLength(3);
    expect(
      within(list).getByRole('button', { name: /^Edit sold \/ redeemed on .*: ₹21,000.00, 3 g$/ }),
    ).toBeInTheDocument();
  });

  it('explains when the balance is older than the last purchase', () => {
    const late = {
      ...tracked,
      investments: [
        ...tracked.investments,
        makeInvestment({ accountId: 'gold', date: today, amountMinor: 100 }),
      ],
    };
    open('gold', late);
    expect(screen.getByRole('region', { name: 'Growth' })).toHaveTextContent(
      /older than your last purchase or sale.*Update the balance to see growth/,
    );
  });

  it('adds a purchase with grams and offers to update today’s balance', async () => {
    const user = userEvent.setup();
    const { client } = open('gold', tracked);
    await user.click(screen.getByRole('button', { name: 'Add investment' }));
    const dialog = screen.getByRole('dialog', { name: 'Add investment' });
    await user.type(within(dialog).getByLabelText('Amount paid (INR)'), '6,500');
    await user.type(within(dialog).getByLabelText('Quantity (g)'), '1');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(dataIn(client)?.investments).toHaveLength(5);
    });
    expect(dataIn(client)?.investments.at(-1)).toMatchObject({
      date: today,
      type: 'invested',
      amountMinor: 650000,
      quantity: '1',
    });
    await user.click(screen.getByRole('button', { name: 'Update balance' }));
    expect(screen.getByRole('dialog', { name: 'Update balance' })).toBeInTheDocument();
  });

  it('records a reward as grams, treating an amount of 0 as empty', async () => {
    const user = userEvent.setup();
    const { client } = open('gold', tracked);
    await user.click(screen.getByRole('button', { name: 'Add investment' }));
    const dialog = screen.getByRole('dialog', { name: 'Add investment' });
    await user.click(within(dialog).getByRole('radio', { name: 'Reward' }));
    await user.type(within(dialog).getByLabelText('Value (INR)'), '0');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent(
      'Enter an amount, a quantity in g, or both.',
    );
    await user.type(within(dialog).getByLabelText('Quantity (g)'), '0,15');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(dataIn(client)?.investments.at(-1)).toMatchObject({
        type: 'reward',
        quantity: '0.15',
      });
    });
    expect(dataIn(client)?.investments.at(-1)).not.toHaveProperty('amountMinor');
    expect(screen.getByRole('status')).toHaveTextContent('Investment saved.');
  });

  it('refuses bad amounts and future dates', async () => {
    const user = userEvent.setup();
    open('gold', tracked);
    await user.click(screen.getByRole('button', { name: 'Add investment' }));
    const dialog = screen.getByRole('dialog', { name: 'Add investment' });
    const save = within(dialog).getByRole('button', { name: 'Save' });
    await user.click(save);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Enter an amount, a quantity in g');
    await user.type(within(dialog).getByLabelText('Amount paid (INR)'), '-5');
    await user.click(save);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('without a minus sign');
    await user.clear(within(dialog).getByLabelText('Amount paid (INR)'));
    await user.type(within(dialog).getByLabelText('Amount paid (INR)'), '5');
    await user.type(within(dialog).getByLabelText('Quantity (g)'), '1.1234567');
    await user.click(save);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('up to 6 decimals');
    await user.clear(within(dialog).getByLabelText('Quantity (g)'));
    const date = within(dialog).getByLabelText('Date');
    await user.clear(date);
    await user.type(date, addYears(today, 1));
    await user.click(save);
    expect(within(dialog).getByRole('alert')).toHaveTextContent('isn’t in the future');
  });

  it('edits an entry, and deletes one with Undo', async () => {
    const user = userEvent.setup();
    const { client } = open('gold', tracked);
    const list = screen.getByRole('region', { name: 'Investments' });
    await user.click(within(list).getByRole('button', { name: /^Edit sold/ }));
    const dialog = screen.getByRole('dialog', { name: 'Edit investment' });
    const amount = within(dialog).getByLabelText('Amount received (INR)');
    expect(amount).toHaveValue('21,000');
    await user.clear(amount);
    await user.type(amount, '22000');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(dataIn(client)?.investments.find((e) => e.id === 'i4')?.amountMinor).toBe(2200000);
    });

    await user.click(within(list).getByRole('button', { name: /^Edit sold/ }));
    await user.click(screen.getByRole('button', { name: 'Delete this entry' }));
    await user.click(
      within(screen.getByRole('group', { name: 'Confirm delete' })).getByRole('button', {
        name: 'Delete',
      }),
    );
    await waitFor(() => {
      expect(dataIn(client)?.investments.map((e) => e.id)).not.toContain('i4');
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => {
      expect(dataIn(client)?.investments.map((e) => e.id)).toContain('i4');
    });
  });

  it('records a money reward on an account without a unit, and needs an amount there', async () => {
    const user = userEvent.setup();
    const { client } = open('gold', {
      ...tracked,
      accounts: tracked.accounts.map((a) => (a.id === 'gold' ? { ...a, performance: {} } : a)),
    });
    await user.click(screen.getByRole('button', { name: 'Add investment' }));
    const dialog = screen.getByRole('dialog', { name: 'Add investment' });
    expect(within(dialog).queryByLabelText(/Quantity/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('radio', { name: 'Reward' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Enter an amount.');
    await user.type(within(dialog).getByLabelText('Value (INR)'), '100');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(dataIn(client)?.investments.at(-1)).toMatchObject({
        type: 'reward',
        amountMinor: 10000,
      });
    });
  });

  it('records a gift as Invested with grams and no amount, typed as ".0065"', async () => {
    const user = userEvent.setup();
    const { client } = open('gold', tracked);
    await user.click(screen.getByRole('button', { name: 'Add investment' }));
    const dialog = screen.getByRole('dialog', { name: 'Add investment' });
    await user.type(within(dialog).getByLabelText('Quantity (g)'), '.0065');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(dataIn(client)?.investments.at(-1)).toMatchObject({
        type: 'invested',
        quantity: '0.0065',
      });
    });
    expect(dataIn(client)?.investments.at(-1)).not.toHaveProperty('amountMinor');
  });

  it('turns tracking off but keeps the entries', async () => {
    const user = userEvent.setup();
    const { client } = open('gold', {
      ...tracked,
      accounts: tracked.accounts.map((a) => (a.id === 'gold' ? { ...a, performance: {} } : a)),
    });
    await user.click(screen.getByRole('button', { name: 'Growth settings' }));
    const dialog = screen.getByRole('dialog', { name: 'Track growth' });
    await user.click(within(dialog).getByRole('switch'));
    expect(dialog).toHaveTextContent('Your investment entries are kept');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(dataIn(client)?.accounts[0]).not.toHaveProperty('performance');
    });
    expect(dataIn(client)?.investments).toHaveLength(4);
    expect(screen.queryByRole('heading', { name: 'Growth' })).not.toBeInTheDocument();
  });
});
