import { z } from 'zod';
import {
  accountSchema,
  balanceEntrySchema,
  historyPointSchema,
  investmentEntrySchema,
  SCHEMA_VERSION,
  settingsSchema,
} from '../schema';

/**
 * Stored file formats in `My Drive/TrackWorth/` since data format v3 (ADR-0014). v4 added
 * `netWorthHistory` to settings.json (ADR-0017); v5 added investments.json and an optional
 * `performance` on accounts (ADR-0020); v6 lets an investment entry leave out its amount or its
 * quantity (ADR-0022). Older files are still read (see `parseStoredFile`) and are
 * written as the current version the next time they change.
 */

export const SETTINGS_FILE = 'settings.json';
export const ACCOUNTS_FILE = 'accounts.json';
/** Investment entries (ADR-0020). Absent until the first entry is saved; absent means none. */
export const INVESTMENTS_FILE = 'investments.json';
/** The v1/v2 single file, migrated on first load and then moved to Drive's trash. */
export const LEGACY_FILE = 'trackworth-data.json';

const periodSchema = z.object({
  file: z.string().regex(/^balances\/\d{4}\.json$/),
  from: z.iso.date(),
  to: z.iso.date(),
});

export const settingsFileSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  updatedAt: z.iso.datetime(),
  baseCurrency: z.string().regex(/^[A-Z]{3}$/),
  settings: settingsSchema,
  /** Every balance file and the exact period it owns. */
  balanceFiles: z.array(periodSchema),
  /** Earlier monthly net-worth totals (ADR-0017). */
  netWorthHistory: z.array(historyPointSchema),
});

export const accountsFileSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  updatedAt: z.iso.datetime(),
  accounts: z.array(accountSchema),
});

export const balanceFileSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  updatedAt: z.iso.datetime(),
  /** Informational copy of the period; settings.json is authoritative. */
  from: z.iso.date(),
  to: z.iso.date(),
  balances: z.array(balanceEntrySchema),
});

export const investmentsFileSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  updatedAt: z.iso.datetime(),
  investments: z.array(investmentEntrySchema),
});

export type SettingsFile = z.infer<typeof settingsFileSchema>;
export type AccountsFile = z.infer<typeof accountsFileSchema>;
export type BalanceFile = z.infer<typeof balanceFileSchema>;
export type InvestmentsFile = z.infer<typeof investmentsFileSchema>;

export type StoredParse<T> =
  | { ok: true; value: T }
  | { ok: false; reason: 'newer-version'; schemaVersion: number }
  | { ok: false; reason: 'invalid'; message: string };

/**
 * A v3, v4 or v5 stored file as the current version. Their shapes are the same except that v3's
 * settings.json has no `netWorthHistory` (added empty); v6 only accepts more (ADR-0022). Other
 * values pass through unchanged.
 */
function fromOlder(raw: unknown): unknown {
  const old = z
    .looseObject({ schemaVersion: z.union([z.literal(3), z.literal(4), z.literal(5)]) })
    .safeParse(raw);
  if (!old.success) return raw;
  const upgraded: Record<string, unknown> = { ...old.data, schemaVersion: SCHEMA_VERSION };
  if (old.data.schemaVersion === 3 && 'balanceFiles' in upgraded) upgraded.netWorthHistory = [];
  return upgraded;
}

/** Parse one stored file, refusing files written by a newer app version. */
export function parseStoredFile<T>(schema: z.ZodType<T>, raw: unknown): StoredParse<T> {
  const version = z.object({ schemaVersion: z.int().positive() }).safeParse(raw);
  if (version.success && version.data.schemaVersion > SCHEMA_VERSION) {
    return { ok: false, reason: 'newer-version', schemaVersion: version.data.schemaVersion };
  }
  const result = schema.safeParse(fromOlder(raw));
  return result.success
    ? { ok: true, value: result.data }
    : { ok: false, reason: 'invalid', message: z.prettifyError(result.error) };
}
