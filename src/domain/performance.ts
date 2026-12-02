import { addYears, isoDateToUtcMs } from './dates';
import { quantityToMicros } from './quantity';
import type { Account, BalanceEntry, InvestmentEntry } from './schema';

/**
 * How a tracked account is doing (ADR-0020), from its investment entries and balances:
 *
 *   growth = value now + money got back − money paid
 *
 * Rewards and interest count as growth: rewards add quantity at no cost, interest left in the
 * holding is in the value, and interest paid out is money got back. Pure; no prices are fetched
 * and nothing is projected.
 */

/** Per-year growth is shown only once the first entry is at least this many years old. */
export const PER_YEAR_MIN_YEARS = 1;

export type PerYear =
  | { status: 'ok'; percent: number }
  /** The first entry is less than PER_YEAR_MIN_YEARS old; `from` is when it will show. */
  | { status: 'too-soon'; from: string }
  /** No money paid, or the rate couldn't be found. */
  | { status: 'unavailable' };

export interface Units {
  /** Units bought (invested entries), in millionths. */
  boughtMicros: number;
  /** Units held now: bought + rewards − sold, in millionths. */
  heldMicros: number;
  /** Money paid per unit bought, in minor units; null unless every purchase has a quantity. */
  averageCostMinor: number | null;
  /** Value per unit held now, in minor units; null without a value or units. */
  valuePerUnitMinor: number | null;
}

interface Totals {
  paidMinor: number;
  gotBackMinor: number;
  /** The first entry's date. */
  since: string;
  /** Only when the account has a unit. */
  units?: Units;
}

export type Performance =
  | { status: 'no-entries' }
  /** No balance yet on or before the date. */
  | ({ status: 'no-balance' } & Totals)
  /**
   * The latest balance is older than the latest purchase or sale, so it doesn't include that
   * money yet; showing growth would be wrong until the balance is updated.
   */
  | ({ status: 'stale-balance'; balanceDate: string; entryDate: string } & Totals)
  | ({
      status: 'ok';
      valueMinor: number;
      /** The date of the balance the value comes from. */
      valueDate: string;
      growthMinor: number;
      /** growth ÷ paid × 100; null when nothing was paid (e.g. only rewards). */
      growthPercent: number | null;
      perYear: PerYear;
    } & Totals);

const DAY_MS = 86_400_000;
const yearsBetween = (from: string, to: string) =>
  (isoDateToUtcMs(to) - isoDateToUtcMs(from)) / DAY_MS / 365;

/** Money in (negative) and out (positive) of the user's pocket, by date. */
export interface CashFlow {
  date: string;
  amountMinor: number;
}

/**
 * The yearly rate r at which the flows' present value is 0 (money-weighted return, "XIRR").
 * Found by bisection, which always converges once a sign change is bracketed. Returns null when
 * there is no such rate in (−99.99%, +10,000%).
 */
export function annualRate(flows: readonly CashFlow[]): number | null {
  const first = flows[0];
  if (!first || flows.length < 2) return null;
  const npv = (rate: number) =>
    flows.reduce(
      (sum, f) => sum + f.amountMinor / (1 + rate) ** yearsBetween(first.date, f.date),
      0,
    );
  let low = -0.9999;
  let high = 100;
  let atLow = npv(low);
  if (!Number.isFinite(atLow) || Math.sign(atLow) === Math.sign(npv(high))) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (low + high) / 2;
    const atMid = npv(mid);
    if (Math.sign(atMid) === Math.sign(atLow)) {
      low = mid;
      atLow = atMid;
    } else {
      high = mid;
    }
  }
  return (low + high) / 2;
}

const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);

/**
 * The entry as money from the user's point of view: paid in (negative), got back (positive), or
 * nothing (a reward, which has no amount).
 */
function cashFlowOf(entry: InvestmentEntry): number {
  const amount = entry.amountMinor ?? 0;
  if (entry.type === 'invested') return -amount;
  return entry.type === 'reward' ? 0 : amount;
}

function unitsOf(entries: readonly InvestmentEntry[], paidMinor: number): Units {
  let boughtMicros = 0;
  let heldMicros = 0;
  let everyPurchaseHasQuantity = true;
  for (const entry of entries) {
    const micros = entry.quantity === undefined ? null : quantityToMicros(entry.quantity);
    const units = micros ?? 0;
    if (entry.type === 'invested') {
      if (micros === null) everyPurchaseHasQuantity = false;
      boughtMicros += units;
      heldMicros += units;
    } else if (entry.type === 'reward') {
      heldMicros += units;
    } else if (entry.type === 'sold') {
      heldMicros -= units;
    }
  }
  return {
    boughtMicros,
    heldMicros,
    averageCostMinor:
      everyPurchaseHasQuantity && boughtMicros > 0
        ? Math.round((paidMinor * 1_000_000) / boughtMicros)
        : null,
    valuePerUnitMinor: null,
  };
}

/**
 * The account's performance as of `asOf` (YYYY-MM-DD), using entries and balances dated on or
 * before it. Balances are signed; for the assets this applies to they're normally positive.
 */
export function accountPerformance(
  account: Pick<Account, 'id' | 'performance'>,
  balances: readonly BalanceEntry[],
  investments: readonly InvestmentEntry[],
  asOf: string,
): Performance {
  const entries = investments
    .filter((e) => e.accountId === account.id && e.date <= asOf)
    .sort(byDate);
  const first = entries[0];
  if (!first) return { status: 'no-entries' };

  let paidMinor = 0;
  let gotBackMinor = 0;
  for (const entry of entries) {
    const flow = cashFlowOf(entry);
    if (flow < 0) paidMinor -= flow;
    else gotBackMinor += flow;
  }
  const units = account.performance?.unit === undefined ? undefined : unitsOf(entries, paidMinor);
  const totals: Totals = { paidMinor, gotBackMinor, since: first.date, ...(units && { units }) };

  const latest = balances
    .filter((b) => b.accountId === account.id && b.date <= asOf)
    .reduce<BalanceEntry | undefined>(
      (best, b) => (!best || b.date > best.date ? b : best),
      undefined,
    );
  if (!latest) return { status: 'no-balance', ...totals };

  const lastMove = entries.findLast((e) => e.type === 'invested' || e.type === 'sold');
  if (lastMove && lastMove.date > latest.date) {
    return {
      status: 'stale-balance',
      balanceDate: latest.date,
      entryDate: lastMove.date,
      ...totals,
    };
  }

  const valueMinor = latest.amountMinor;
  const growthMinor = valueMinor + gotBackMinor - paidMinor;
  if (units) {
    units.valuePerUnitMinor =
      units.heldMicros > 0 ? Math.round((valueMinor * 1_000_000) / units.heldMicros) : null;
  }
  return {
    status: 'ok',
    ...totals,
    valueMinor,
    valueDate: latest.date,
    growthMinor,
    growthPercent: paidMinor > 0 ? (growthMinor / paidMinor) * 100 : null,
    perYear: perYearOf(entries, paidMinor, valueMinor, latest.date),
  };
}

function perYearOf(
  entries: readonly InvestmentEntry[],
  paidMinor: number,
  valueMinor: number,
  valueDate: string,
): PerYear {
  const first = entries[0];
  if (!first || paidMinor <= 0) return { status: 'unavailable' };
  const from = addYears(first.date, PER_YEAR_MIN_YEARS);
  if (valueDate < from) return { status: 'too-soon', from };
  const flows: CashFlow[] = entries
    .map((entry) => ({ date: entry.date, amountMinor: cashFlowOf(entry) }))
    .filter((flow) => flow.amountMinor !== 0);
  flows.push({ date: valueDate, amountMinor: valueMinor });
  const rate = annualRate(flows);
  return rate === null ? { status: 'unavailable' } : { status: 'ok', percent: rate * 100 };
}
