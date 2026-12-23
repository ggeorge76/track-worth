import { z } from 'zod';

/**
 * Frozen copy of the version 5 data shape (ADR-0020 added investment entries and account
 * `performance`). Never edit: it describes data that may still exist in users' Drives. Used only
 * to validate input to the v5 → v6 migration.
 */
const id = z.string().min(1).max(64);
const currencyCode = z.string().regex(/^[A-Z]{3}$/);
const tag = z.string().trim().min(1).max(40);

export const dataFileV5Schema = z.object({
  schemaVersion: z.literal(5),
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
      performance: z.object({ unit: z.string().trim().min(1).max(12).optional() }).optional(),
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
  investments: z.array(
    z
      .object({
        id,
        accountId: id,
        date: z.iso.date(),
        type: z.enum(['invested', 'sold', 'paid-out', 'reward']),
        amountMinor: z.int().positive().optional(),
        quantity: z
          .string()
          .regex(/^\d{1,9}(\.\d{1,6})?$/)
          .refine((q) => /[1-9]/.test(q))
          .optional(),
        note: z.string().max(500).optional(),
        recordedAt: z.iso.datetime(),
      })
      // v5: a reward had a quantity and no amount; every other kind had an amount.
      .refine((e) =>
        e.type === 'reward'
          ? e.amountMinor === undefined && e.quantity !== undefined
          : e.amountMinor !== undefined,
      ),
  ),
});

export type DataFileV5 = z.infer<typeof dataFileV5Schema>;
