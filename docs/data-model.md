# Data model

The user's data lives in their Google Drive as readable JSON files (ADR-0014). Source of truth for
the shapes: [`src/domain/schema.ts`](../src/domain/schema.ts) (the data as the app uses it) and
[`src/domain/storage/files.ts`](../src/domain/storage/files.ts) (the stored files). Evolution rules
are in [ADR-0006](adr/0006-data-file-schema-and-migrations.md); how data is split across files is in
[ADR-0014](adr/0014-split-data-into-financial-year-files.md).

**Current schema version:** `6`

## Stored files

```
My Drive/TrackWorth/
  settings.json            settings, the period of every balance file, earlier net-worth history
  accounts.json            all accounts
  balances/
    2025.json              entries dated 2025-04-01 … 2026-03-31 (April financial year)
    2026.json              the current financial year
  investments.json         investment entries (ADR-0020); only once the first one is saved
```

Every file has `schemaVersion` and `updatedAt` (when it was last written). A file written by a
newer app version is refused, never overwritten.

### settings.json

```json
{
  "schemaVersion": 6,
  "updatedAt": "2026-11-23T09:30:00.000Z",
  "baseCurrency": "INR",
  "settings": { "financialYearStartMonth": 4, "customTags": ["🪙 Gold"] },
  "balanceFiles": [
    { "file": "balances/2025.json", "from": "2025-04-01", "to": "2026-03-31" },
    { "file": "balances/2026.json", "from": "2026-04-01", "to": "2027-03-31" }
  ],
  "netWorthHistory": [{ "date": "2011-04-30", "amountMinor": 157828533, "currency": "INR" }]
}
```

`balanceFiles` is **authoritative**: periods never overlap or leave gaps, every file is named after
the year its period starts, and a file only owns the entries dated within its period. Changing the
financial year re-periods only the current and previous files (ADR-0014).

`netWorthHistory` holds monthly totals from before the user had accounts in TrackWorth (ADR-0017).
It is usually empty.

### accounts.json

```json
{
  "schemaVersion": 6,
  "updatedAt": "2026-11-23T09:30:00.000Z",
  "accounts": [
    {
      "id": "6f1c2c1e-4b8a-4a59-9d0e-2a7f1f0b9c11",
      "name": "Savings 🏦",
      "kind": "asset",
      "tag": "Cash",
      "liquidity": 5,
      "currency": "INR",
      "balanceSource": "HDFC NetBanking",
      "archived": false,
      "createdAt": "2026-01-03T10:00:00.000Z"
    }
  ]
}
```

### balances/2026.json

```json
{
  "schemaVersion": 6,
  "updatedAt": "2026-11-23T09:30:00.000Z",
  "from": "2026-04-01",
  "to": "2027-03-31",
  "balances": [
    {
      "id": "c3d9…",
      "accountId": "6f1c2c1e-4b8a-4a59-9d0e-2a7f1f0b9c11",
      "date": "2026-11-01",
      "amountMinor": 52341200,
      "recordedAt": "2026-11-01T08:00:00.000Z"
    }
  ]
}
```

`from`/`to` are an informational copy of the period; `settings.json` decides. Entries are sorted
by date.

### investments.json (ADR-0020)

```json
{
  "schemaVersion": 6,
  "updatedAt": "2026-12-02T09:30:00.000Z",
  "investments": [
    {
      "id": "9b1e…",
      "accountId": "6f1c2c1e-4b8a-4a59-9d0e-2a7f1f0b9c11",
      "date": "2024-03-01",
      "type": "invested",
      "amountMinor": 6200000,
      "quantity": "10",
      "recordedAt": "2024-03-01T08:00:00.000Z"
    }
  ]
}
```

One file for all accounts, sorted by date. It doesn't exist until the first entry is saved (no
file = no entries); once it exists it is kept, empty if every entry is deleted. Entries dated
years back don't create balance year files.

## Fields

In memory the app works with one combined dataset (`DataFile`): `schemaVersion`, `updatedAt`
(latest of the files), `baseCurrency`, `settings`, `accounts`, `balances`, `netWorthHistory`,
`investments`.

`baseCurrency` is the currency totals, charts and insights are shown in. Other currencies are
converted with exchange rates kept on the device, never stored in Drive (ADR-0018).

### Settings

| Field                     | Type     | Notes                                                                  |
| ------------------------- | -------- | ---------------------------------------------------------------------- |
| `financialYearStartMonth` | 1–12     | Month the financial year starts. Default `4` (April–March).            |
| `customTags`              | string[] | Tags the user added. The built-in defaults are not stored (see below). |

### Account

| Field           | Type                    | Notes                                                                                                      |
| --------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| `id`            | string (UUID)           | Never reused.                                                                                              |
| `name`          | string, 1–100 chars     | Free text, emoji allowed.                                                                                  |
| `kind`          | `asset` \| `liability`  | Decides the default sign of new balances. Editable; changing it can optionally negate existing balances.   |
| `tag`           | string, 1–40 chars      | One per account, free text, emoji allowed.                                                                 |
| `liquidity`     | integer 1–5             | 1 = low (hard to turn into cash) … 5 = high (cash-like).                                                   |
| `currency`      | ISO 4217 code           | All balances of this account are in this currency.                                                         |
| `balanceSource` | string ≤ 60, optional   | Where the balance is read from. Orders accounts so one source's accounts are consecutive.                  |
| `archived`      | boolean                 | Hidden from totals, history kept.                                                                          |
| `note`          | string ≤ 2000, optional | Notes.                                                                                                     |
| `performance`   | object, optional        | Present when the account tracks performance (ADR-0020). `unit` (≤ 12 chars, e.g. `g`) turns on quantities. |
| `createdAt`     | ISO-8601 UTC            |                                                                                                            |

**Default tags** (always offered, not stored): Equity, Fixed Income, Real Assets, Alternative
Assets, Cash. A tag typed for an account that isn't a default is added to
`settings.customTags`. Tags match case-insensitively; the first spelling is kept.

### BalanceEntry

| Field         | Type                   | Notes                                                                 |
| ------------- | ---------------------- | --------------------------------------------------------------------- |
| `id`          | string (UUID)          |                                                                       |
| `accountId`   | string                 | Must reference an existing `Account.id`.                              |
| `date`        | `YYYY-MM-DD`           | The user's calendar date. **At most one entry per account per date.** |
| `amountMinor` | integer (signed)       | Minor units (cents). Liabilities are normally negative.               |
| `note`        | string ≤ 500, optional |                                                                       |
| `recordedAt`  | ISO-8601 UTC           | When the entry was created or last changed.                           |

Saving a balance for a date that already has an entry **updates** that entry.

### InvestmentEntry (ADR-0020)

| Field         | Type                                           | Notes                                                                                                |
| ------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `id`          | string (UUID)                                  |                                                                                                      |
| `accountId`   | string                                         | Must reference an existing `Account.id`.                                                             |
| `date`        | `YYYY-MM-DD`                                   | Several per account per day are fine.                                                                |
| `type`        | `invested` \| `sold` \| `paid-out` \| `reward` | Paid in; sold or redeemed; paid out to the user (e.g. interest to the bank); units added at no cost. |
| `amountMinor` | integer > 0, optional                          | Minor units in the account's currency. For `reward` it's the reward's value, never counted as paid.  |
| `quantity`    | decimal string, optional                       | E.g. `"0.15"`: up to 9 digits and 6 decimals, > 0.                                                   |
| `note`        | string ≤ 500, optional                         |                                                                                                      |
| `recordedAt`  | ISO-8601 UTC                                   | When the entry was created or last changed.                                                          |

An entry needs an amount, a quantity, or both, never neither (ADR-0022). Amounts and quantities
are positive; `type` says which way they went. Quantities are strings so
the JSON is exact and readable; `src/domain/quantity.ts` adds them in millionths.

### HistoryPoint (earlier net-worth history, ADR-0017)

| Field         | Type             | Notes                                                        |
| ------------- | ---------------- | ------------------------------------------------------------ |
| `date`        | `YYYY-MM-DD`     | The month's last day. **At most one per currency per date.** |
| `amountMinor` | integer (signed) | Net worth on that date, in minor units.                      |
| `currency`    | ISO 4217 code    |                                                              |

Only the start-page net-worth chart uses these, for dates before the first account entry in that
currency, and not while a tag or liquidity filter is on.

## Derived values (never stored)

All in [`src/domain/`](../src/domain/):

- **Current balance:** the entry with the latest `date` (`latestBalance()`).
- **Changes** (`balanceStats()`), current balance minus:
  - the previous entry;
  - the last entry dated before the current month;
  - the last entry dated before the current financial year.
- **All-time high:** assets: highest balance. Liabilities: peak debt (most negative). Ties go to
  the earliest date.
- **Net worth:** sum of active accounts' current balances, converted to the base currency at
  today's rate (`netWorthInBase()`, ADR-0018).
- **Performance** (`accountPerformance()`, ADR-0020): growth = latest balance + money got back
  (`sold`, `paid-out`) − money paid (`invested`); growth % = growth ÷ paid; per year = the
  money-weighted yearly rate (XIRR), once the first entry is a year old. No figure when there's no
  balance, or when the latest balance is older than the latest `invested` or `sold` entry.
- **Overall growth** (`overallGrowth()`): the same across tracked asset accounts in view, in the
  base currency: payments and sales at their month's rate, values at today's rate (ADR-0018).
- **Balance-source order:** grouped by source alphabetically (no source last), then by name
  (`orderByBalanceSource()`). Used for previous/next on the details page.

## History

| Version | Change                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1       | Initial. Fixed `category` list, liabilities stored as positive "amount owed".                                                                                                                                                                                                                                                                                                                                                  |
| 2       | `category` → free-text `tag`; added `liquidity`, `balanceSource`, `settings`; balances signed (liabilities negated); one entry per account per day (the latest recorded is kept). Migration: `src/domain/migrations/v1ToV2.ts`.                                                                                                                                                                                                |
| 3       | Same fields; stored split across `settings.json`, `accounts.json` and one `balances/<year>.json` per financial year (ADR-0014). The old single file is upgraded on first load, verified, then moved to Drive's trash. Migration: `src/services/storage/dataStore.ts` (`migrate`).                                                                                                                                              |
| 4       | Added `netWorthHistory` (in `settings.json`; ADR-0017). v3 data loads with an empty list; v3 stored files are read and rewritten as v4 when they next change. Migration: `src/domain/schema.ts` (step 3) and `src/domain/storage/files.ts` (`fromOlder`).                                                                                                                                                                      |
| 5       | Added investment entries (`investments`, stored in `investments.json`) and an optional `performance` on accounts (ADR-0020). v4 data loads with no entries; v4 stored files are read and rewritten as v5 when they next change; data kept on the device by an older version is upgraded when read. Migration: `src/domain/schema.ts` (step 4), `src/domain/storage/files.ts` (`fromOlder`), `src/services/cache/workspace.ts`. |
| 6       | An investment entry may leave out its amount or its quantity (not both), for every kind; a `reward` may have an amount, its value (ADR-0022). Every v5 file is valid v6 data; v5 stored files are rewritten as v6 when they next change. Migration: `src/domain/schema.ts` (step 5), `src/domain/storage/files.ts` (`fromOlder`).                                                                                              |
