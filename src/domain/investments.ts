import type { ChangeOptions } from './accounts';
import {
  dataFileSchema,
  type Account,
  type DataFile,
  type InvestmentEntry,
  type InvestmentType,
} from './schema';

/**
 * Changes to performance tracking and investment entries (ADR-0020). Pure functions for
 * `useUpdateDataFile`; each returns a validated copy of the data.
 */

export interface InvestmentInput {
  accountId: string;
  date: string;
  type: InvestmentType;
  /** Positive minor units; 0 or left out means no amount (ADR-0022). */
  amountMinor?: number | undefined;
  /** Stored quantity string (see domain/quantity.ts), when the account has a unit. */
  quantity?: string | undefined;
  note?: string | undefined;
}

function accountOf(data: DataFile, accountId: string): Account {
  const account = data.accounts.find((a) => a.id === accountId);
  if (!account) throw new Error(`Unknown account ${accountId}`);
  return account;
}

function entryFrom(input: InvestmentInput, id: string, recordedAt: string): InvestmentEntry {
  const note = input.note?.trim();
  return {
    id,
    accountId: input.accountId,
    date: input.date,
    type: input.type,
    ...(input.amountMinor !== undefined &&
      input.amountMinor > 0 && { amountMinor: input.amountMinor }),
    ...(input.quantity !== undefined && { quantity: input.quantity }),
    ...(note && { note }),
    recordedAt,
  };
}

/** The account's investment entries, newest first (same day: most recently recorded first). */
export function accountInvestments(
  investments: readonly InvestmentEntry[],
  accountId: string,
): InvestmentEntry[] {
  return investments
    .filter((e) => e.accountId === accountId)
    .sort((a, b) => b.date.localeCompare(a.date) || b.recordedAt.localeCompare(a.recordedAt));
}

/**
 * Turn performance tracking on (with an optional unit such as "g") or off (`null`). Turning it
 * off keeps the entries, so turning it back on shows them again.
 */
export function setPerformanceTracking(
  data: DataFile,
  accountId: string,
  tracking: { unit?: string | undefined } | null,
): DataFile {
  accountOf(data, accountId);
  const unit = tracking?.unit?.trim();
  return dataFileSchema.parse({
    ...data,
    accounts: data.accounts.map((a) => {
      if (a.id !== accountId) return a;
      if (tracking) return { ...a, performance: unit ? { unit } : {} };
      const untracked = { ...a };
      delete untracked.performance;
      return untracked;
    }),
  });
}

export function addInvestment(
  data: DataFile,
  input: InvestmentInput,
  { now, newId }: ChangeOptions,
): DataFile {
  accountOf(data, input.accountId);
  return dataFileSchema.parse({
    ...data,
    investments: [...data.investments, entryFrom(input, newId(), now.toISOString())],
  });
}

export function updateInvestment(
  data: DataFile,
  entryId: string,
  input: Omit<InvestmentInput, 'accountId'>,
  { now }: Pick<ChangeOptions, 'now'>,
): DataFile {
  const existing = data.investments.find((e) => e.id === entryId);
  if (!existing) throw new Error(`Unknown investment ${entryId}`);
  const updated = entryFrom(
    { ...input, accountId: existing.accountId },
    existing.id,
    now.toISOString(),
  );
  return dataFileSchema.parse({
    ...data,
    investments: data.investments.map((e) => (e.id === entryId ? updated : e)),
  });
}

export function deleteInvestment(data: DataFile, entryId: string): DataFile {
  if (!data.investments.some((e) => e.id === entryId))
    throw new Error(`Unknown investment ${entryId}`);
  return { ...data, investments: data.investments.filter((e) => e.id !== entryId) };
}

/** Undo a delete. Skipped if the entry is back already or its account is gone. */
export function restoreInvestment(data: DataFile, entry: InvestmentEntry): DataFile {
  if (data.investments.some((e) => e.id === entry.id)) return data;
  if (!data.accounts.some((a) => a.id === entry.accountId)) return data;
  return dataFileSchema.parse({ ...data, investments: [...data.investments, entry] });
}
