---
# MADR 4.0 — https://adr.github.io/madr/
status: Accepted
date: 2026-12-02
decision-makers: [project owner]
---

# Show how an account is performing, from dated investment entries

## Context and Problem Statement

TrackWorth records what each account is **worth** on a date, but not what the user **paid** for it.
So it can say "gold is worth ₹80,500" but not "gold is up 7% since you bought it, about 4% a year".
Investments are bought in instalments, partly sold or redeemed, pay interest out to a bank
account, and sometimes add to themselves at no cost (digital gold pays interest as **grams**).
Different account types have different extra details (grams, fund units, coins). How do we show an
honest growth figure for any account, without a separate design per account type?

## Decision Drivers

- **Honest numbers** (SOUL.md): growth only from figures the user entered; no market prices fetched,
  no projections. Never show a figure we can't stand behind (e.g. a per-year rate over a few days).
- **The owner's model of growth:** anything that adds value without the user paying is growth:
  interest, rewards, rises in value. Interest paid out to the bank is still growth.
- **Manual and fast:** extra entries are needed only when money moves (a purchase or a sale), not at
  every balance update. Accounts that don't need it (a savings account) stay exactly as they are.
- **Data-file contract** (ADR-0006): additive change, new `SCHEMA_VERSION`, migration from v4,
  readable JSON in the user's Drive (ADR-0014). Offline edits merge (ADR-0015).
- **Correctness:** money in integer minor units; quantities (grams, units) summed without float drift.
- **Small:** one concept that works for every type, with type-specific details added later only if
  needed.

## Considered Options

1. **Generic investment entries per account** (invested / sold / paid out / reward), with an optional
   quantity, kept in a new `investments.json`. Growth and per-year growth are calculated from
   those entries and the existing balances.
2. **The same entries, stored in the financial-year balance files** next to the balances.
3. **Per-type fields on the account** (e.g. gold: total grams and total invested; deposit: principal
   and rate), with no dated entries.
4. **Do nothing**: the user keeps purchase records elsewhere (a spreadsheet).

## Decision Outcome

Chosen option: **1, generic investment entries in `investments.json`**. One model covers gold, funds,
digital assets, deposits and property, because each reduces to "money (or units) in, money (or units)
out, and what it's worth now". The dates make the per-year figure possible, and a single entry on a
chosen date covers holdings bought long ago at an average price. A separate file keeps a holding
bought in 2015 from creating ten near-empty year files (option 2).

### What is stored

A new list of **investment entries**, each belonging to one account:

| Field         | Meaning                                                                                                                       |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `id`          | Unique id                                                                                                                     |
| `accountId`   | The account                                                                                                                   |
| `date`        | `YYYY-MM-DD`                                                                                                                  |
| `type`        | `invested`, `sold`, `paid-out` or `reward`                                                                                    |
| `amountMinor` | Money, **always positive**, in the account's currency. Its meaning comes from `type`. Not used for `reward` (no money moves). |
| `quantity`    | Optional decimal string, e.g. `"0.150"` (grams, units, coins). Positive; its direction comes from `type`.                     |
| `note`        | Optional free text                                                                                                            |
| `recordedAt`  | When it was created or last changed                                                                                           |

- `invested`: you paid money (and received a quantity). Also used for "everything I put in so far",
  at an average price, on a date the user chooses.
- `sold`: part or all of the holding was sold or redeemed; money (and quantity) came back to you.
- `paid-out`: the holding paid you money that left it (interest or a dividend to your bank).
- `reward`: the holding grew in quantity at no cost (interest or a bonus paid in grams or units).

Interest or dividends that **stay inside** the holding aren't entered at all. They're already part
of the balance, so they show up as growth by themselves.

Amounts are stored positive with a `type`, never as signed cash flows, so the file reads the way the
user thinks ("invested 62,000", "sold 21,000"), not "-62,000".

Quantities are decimal **strings** (`"12.200"`), parsed into integer millionths in `domain/`, so
sums are exact and the JSON stays readable. A number would invite float rounding (SOUL.md: no
floats where exactness matters).

Each account gets an optional `performance` object. When present, the account tracks performance:

```json
"performance": { "unit": "g" }
```

`unit` (optional, free text up to 12 characters, e.g. `g`, `units`, `coins`) turns on quantities
for that account. More per-type details (a deposit's rate and maturity date, a loan's terms) are
**not** part of this decision. They'll be proposed separately if needed.

Performance applies to **assets** only for now. Loans (liabilities) are a later step.

### What is calculated (pure functions in `src/domain/`)

As of a date (today by default), for one account:

- **Paid** = sum of `invested` amounts.
- **Got back** = sum of `sold` and `paid-out` amounts.
- **Value** = the latest balance on or before that date (as everywhere else).
- **Growth** = value + got back − paid. **Growth %** = growth ÷ paid.
- **Per year** = the annual rate that turns the dated money in and out into today's value
  (money-weighted, the method spreadsheets call XIRR). It's shown only when the first entry is at
  least **one year** old; over a shorter time a yearly rate exaggerates (2% in a month is not "27%
  a year"), so the app shows "less than a year" instead.
- **With a unit:** units held = invested + reward − sold units. Average cost per unit = paid ÷ units
  bought. Value per unit = value ÷ units held.
- **Overall growth** (the account list) sums tracked accounts in the base currency. Money in and out
  is converted at the rate for its month and the value at today's rate (ADR-0018). Currency moves
  are therefore part of overall growth, and the app says so.

The app shows **no figure** rather than a wrong one:

- Before any balance exists, there's no value.
- If the latest balance is older than the latest `invested` or `sold` entry, the balance doesn't
  reflect that purchase or sale yet. The app asks for an updated balance instead of showing growth.
- If paid is 0 (e.g. only rewards), there's no %.

### Where it lives (ADR-0014, ADR-0015)

- A new Drive file, `My Drive/TrackWorth/investments.json`
  (`{ schemaVersion, updatedAt, investments: [...] }`), written only when entries change. Absent
  means no entries, and older data has none.
- The in-memory `DataFile` gains `investments`. Entries merge by id, like balances (ADR-0015).
  Entries of a deleted account are removed with it.
- `SCHEMA_VERSION` 4 → 5. The v4 → v5 migration adds `investments: []`, and accounts keep no
  `performance` object. A v4 app refuses to write v5 files (ADR-0006).
- Exports: the JSON backup includes the entries. An entries CSV can follow later.

### Consequences

- Good, because one model serves every asset type, and per-type extras stay optional.
- Good, because it follows the owner's model: rewards and interest count as growth, sells and
  payouts as money back, and nothing is a "negative investment".
- Good, because the user only enters something when money moves. Balance updates stay as fast as
  today.
- Good, because the figures come from the user's own entries; nothing is fetched or forecast.
- Bad, because it's a schema change and a new Drive file: a migration, a new file to load, save,
  merge and test, and older app versions must be updated before they can write.
- Bad, because per-year growth (XIRR) is a numeric solve that can fail to converge in rare cases. The
  app then shows no per-year figure instead of a guess.
- Bad, because growth depends on the user keeping entries and balances in step. The app can only
  warn when a balance is older than an investment, not detect every missing entry.
- Bad, because overall growth in the base currency mixes in currency moves; it's labelled, but it's
  one more thing to explain.

### Confirmation

- `domain/` tests (100% branches) for growth, growth %, per-year growth (known XIRR cases, the
  one-year rule, non-convergence), quantities (exact decimal sums), the stale-balance rule, and the
  v4 → v5 migration with a v4 fixture.
- Storage tests: `investments.json` written only when entries change, absent file = no entries, merge
  by id, entries removed with their account.
- Review checklist: no market prices, no projections; growth labels say what they're based on.

## Pros and Cons of the Options

### 1. Generic entries in `investments.json` (chosen)

- Good, because it covers every type with four entry kinds and an optional quantity.
- Good, because a separate small file means no change to how balances are split by year.
- Bad, because it adds a fourth kind of Drive file.

### 2. Entries in the financial-year balance files

- Good, because no new file type; entries sit with the balances of the same period.
- Bad, because entries for old holdings (one entry dated 2015) would create a year file for every year
  since, each nearly empty, as balance files must cover every date without gaps (ADR-0014).
- Bad, because every balance-file write would also carry entries, making merges and diffs noisier.

### 3. Per-type fields on the account, no dated entries

- Good, because it's simple to enter: "invested ₹95,000, 15 g".
- Bad, because without dates there's no per-year figure, one of the two figures the owner asked for.
- Bad, because sells, payouts and rewards can't be recorded, so growth would be wrong after the first
  partial sale.
- Bad, because every new account type needs new fields and a schema change.

### 4. Do nothing

- Good, because no schema change and no new code.
- Bad, because the owner's main question ("how is this investment doing?") stays unanswered in the
  app, and the data stays split between TrackWorth and a spreadsheet.

## More Information

- Spec and build order: [docs/product/account-performance.md](../product/account-performance.md).
- Related: ADR-0006 (schema versions), ADR-0014 (Drive files), ADR-0015 (offline merge), ADR-0018
  (currency conversion).
- Revisit if per-type details (deposits, loans) need their own fields, or if users want to see
  growth for a chosen period (e.g. this financial year) instead of since the first entry.
