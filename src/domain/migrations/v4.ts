import { z } from 'zod';

/**
 * Frozen copy of the version 4 data shape (ADR-0017 added `netWorthHistory`). Never edit: it
 * describes data that may still exist in users' Drives. Used only to validate input to the
 * v4 → v5 migration.
 */
const id = z.string().min(1).max(64);
const currencyCode = z.string().regex(/^[A-Z]{3}$/);
const tag = z.string().trim().min(1).max(40);

export const dataFileV4Schema = z.object({
  schemaVersion: z.literal(4),
  updatedAt: z.iso.datetime(),
  baseCurrency: currencyCode,
  settings: z.object({
    financialYearStartMonth: z.int().min(1).max(12),
    customTags: z.array(tag),
  }),
  accounts: z.array(
    z.object({
      id,
      name: z.string().trim().min(1).max(100),
      kind: z.enum(['asset', 'liability']),
      tag,
      liquidity: z.int().min(1).max(5),
      currency: currencyCode,
      balanceSource: z.string().trim().min(1).max(60).optional(),
      archived: z.boolean(),
      note: z.string().max(2000).optional(),
      createdAt: z.iso.datetime(),
    }),
  ),
  balances: z.array(
    z.object({
      id,
      accountId: id,
      date: z.iso.date(),
      amountMinor: z.int(),
      note: z.string().max(500).optional(),
      recordedAt: z.iso.datetime(),
    }),
  ),
  netWorthHistory: z.array(
    z.object({
      date: z.iso.date(),
      amountMinor: z.int(),
      currency: currencyCode,
    }),
  ),
});

export type DataFileV4 = z.infer<typeof dataFileV4Schema>;
