# Account performance (spec)

Status: **accepted** (with [ADR-0020](../adr/0020-account-performance-from-investment-entries.md)).
Requirements R-G1 … R-G8 in [requirements.md](requirements.md).

## Goal

Answer "how is this investment doing?" for gold, mutual funds, digital assets, deposits and
property, using only what the user entered: what they paid, what came back to them, and what it's
worth now (the balance they already enter).

**Growth** is anything that adds value without the user paying: price rises, interest, rewards. Money
the holding paid out to the user (interest to the bank, a sale) still counts towards growth.

## Words used in the app

| In the app          | Stored `type` | Example                                                                                           |
| ------------------- | ------------- | ------------------------------------------------------------------------------------------------- |
| **Invested**        | `invested`    | Bought 10 g of gold for ₹62,000                                                                   |
| **Sold / redeemed** | `sold`        | Sold 3 g for ₹21,000                                                                              |
| **Paid out to me**  | `paid-out`    | FD interest of ₹4,200 credited to the bank                                                        |
| **Reward**          | `reward`      | 0.15 g of gold added as interest, or a ₹100 bonus (nothing paid; its value is shown, not counted) |

Never "negative", "debit" or "cash flow". Interest that stays inside the holding isn't entered; the
balance already includes it.

## Worked example (digital gold)

| Date        | Entry    | Money   | Grams |
| ----------- | -------- | ------- | ----- |
| 2024-03-01  | Invested | ₹62,000 | 10    |
| 2024-09-01  | Invested | ₹33,000 | 5     |
| 2025-03-01  | Reward   | –       | 0.2   |
| 2025-10-01  | Sold     | ₹21,000 | 3     |
| Balance now |          | ₹80,500 |       |

- Paid ₹95,000 · got back ₹21,000 · value ₹80,500.
- **Growth** = 80,500 + 21,000 − 95,000 = **+₹6,500 (+6.8%)**.
- **Per year** (as of 2 Dec 2026) ≈ **+2.9% a year**: shown, since the first entry is over a year old.
  It's a little higher than 6.8% spread over the 2¾ years, because part of the money went in later
  and ₹21,000 came back in 2025.
- Grams held = 10 + 5 + 0.2 − 3 = **12.2 g**. Average cost ₹6,333/g (95,000 ÷ 15 g bought). Value
  now ₹6,598/g (80,500 ÷ 12.2).

## Screens

### Turning it on (account details → "Track growth…")

- **Track growth…** under "Manage account" on asset accounts opens a popup with a **Track growth**
  switch. Off by default; existing accounts are unchanged. Once on, the pencil on the Growth card
  opens the same popup.
- **Unit** (optional): `g`, `units`, `coins` or anything short. Shown only when tracking is on. With
  a unit, entries ask for a quantity.
- Turning tracking off hides the card but keeps the entries (turning it back on shows them again).
  Deleting entries is a separate, explicit action.

### Performance card (account details, under the balance)

```
Growth                                         ✎
+₹6,500.00
[ +6.8% total ]  [ +2.9% a year ]
Since 1 Mar 2024
┌ Paid ───────────┐ ┌ Worth now ──────┐
│ ₹95,000.00      │ │ ₹80,500.00      │
├ Avg cost per g ─┤ ├ Now per g ──────┤
│ ₹6,333.33       │ │ ₹6,598.36       │
├ Holding ────────┤ ├ Got back ───────┤
│ 12.2 g          │ │ ₹21,000.00      │
└─────────────────┘ └─────────────────┘
```

- Each figure is a labelled tile, two columns so compared figures sit side by side (paid | worth,
  average cost | now). A tile left alone at the end spans both columns. Got back shows only when
  something came back; the unit tiles only with a unit.

- The card shows **both** total and per-year growth (there's room for both on one account); the
  Total | Per year switch is for the account list only.
- When there's no figure, it says why, in plain words:
  - "Add a balance to see growth."
  - "Your latest balance (3 Nov) is older than your last purchase or sale (10 Nov). Update the
    balance to see growth."
  - "Per year shows from 1 Mar 2027" (until the first entry is a year old).
- Colours: `text-positive` / `text-negative`. No arrows, no streaks, no "great job".

### Investments list (account details)

- Under the card, newest first: date, kind, money, quantity, note. Short list with "Show all", like
  the balance history.
- **Add investment** opens a popup:
  - **Kind**: Invested · Sold · Paid out · Reward (segmented control, with a one-line hint);
  - **date** (default today, not in the future);
  - **amount** (_Value_ for a reward);
  - **quantity** (only with a unit). The amount or the quantity may be left empty (or 0), but not
    both (ADR-0022): Invested with no amount is a gift, Sold with no amount is a give-away;
  - **note**.
- Tap an entry to edit or delete it (confirm, with Undo for a few seconds), like balances.
- After saving an **Invested** or **Sold** entry dated today, if today's balance is missing, offer
  "Update balance" (opens the usual popup). This is an offer, not a requirement.

### Account list (start page)

- Tracked accounts show a small **growth badge** under the balance: `+6.8%`, or `+2.9%/yr` in per-year
  mode. Untracked accounts show nothing. When there's no figure, show nothing; the details page
  explains why.
- **Overall growth** of the tracked accounts in view (it follows the filter, like everything on the
  start page) is a line on the net-worth card: `Growth +8.4% · 5 accounts` / `+5.2%/yr`. It's in the
  base currency and labelled "includes currency changes" when currencies are mixed.
- **Switch: Total | Per year**, one setting for the whole list, on the net-worth card next to the
  overall growth line (the controls row above the list has no room at phone width), and
  **remembered** like sort and filter (`trackworth.accountList` in localStorage). In per-year mode,
  accounts whose first entry is less than a year old show no badge.

## Rules

- Assets only, for now.
- Amounts are positive; quantities are positive decimals with up to 6 places, stored as strings.
  An entry needs an amount, a quantity, or both (ADR-0022). A reward's amount is its value and is
  never counted as paid or got back.
- Entry dates can be before the account's first balance (old holdings: one **Invested** entry with
  the average price, on a date the user picks).
- Per year is shown only when the first entry is at least 1 year before the "as of" date, and only if
  the calculation converges.
- Growth uses the latest balance on or before today. If that balance is older than the latest
  **Invested** or **Sold** entry, there's no growth figure (see the card messages).
- Deleting an account deletes its entries (same confirmation as today).
- The JSON export includes entries. CSV export of entries: later.

## Build order (each step its own PR)

1. **Data:** schema v5 (`investments`, `account.performance`), migration from v4, `investments.json`
   load/save/merge, domain functions for growth, %, per-year, quantities, with full tests. No UI.
2. **Account details:** the Track growth switch and unit, the investments list and popup, the
   Performance card. ✅
3. **Account list:** the growth badges, overall growth on the net-worth card, the Total | Per year
   switch (remembered). ✅
4. **Later, if wanted:** a price per unit to fill in the balance ("today's gold price × grams"),
   deposit details (rate, maturity date), growth in Insights by tag, loans, an entries CSV export.

## Decided with the owner (2026-12-02)

1. Per-year growth appears once the first entry is **1 year** old.
2. Growth % = growth ÷ everything paid (may understate the % after large partial sales; fine for now).
3. Overall growth is a line on the **net-worth card**.
4. **Archived** accounts are left out of overall growth, like totals.
