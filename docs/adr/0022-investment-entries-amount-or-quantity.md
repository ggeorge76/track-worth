---
# MADR 4.0 — https://adr.github.io/madr/
status: Proposed
date: 2026-12-03
decision-makers: [project owner]
---

# Let an investment entry leave out its amount or its quantity (data format v6)

Amends [ADR-0020](0020-account-performance-from-investment-entries.md).

## Context and Problem Statement

ADR-0020 (data format v5) required an amount on every investment entry except a reward, and
required a reward to have a quantity and no amount. In use, that blocks real cases: a money reward
on an account without a unit (a ₹100 bonus), a gift of units (1 g of gold received for free), or
units given away. The owner's rule: **an entry needs an amount, a quantity, or both, never neither.**

## Decision Drivers

- The owner's model of growth (ADR-0020): anything that adds value without paying is growth.
- Data-file contract (ADR-0006): an app must not be handed a file it can't read. Files written
  under the new rule would fail v5's checks, so older apps must see them as _newer_, not _broken_.
- Honest numbers: a reward's value is information, not money paid or got back.

## Considered Options

1. **Amount or quantity, either may be empty (not both), for every kind; data format v6.**
2. **Keep v5's rules and add a separate "gift" kind.**
3. **Relax the rule without a version bump.**

## Decision Outcome

Chosen option: **1**. One simple rule covers rewards, gifts and give-aways without new kinds.

- Every kind may have an amount (> 0), a quantity, or both, but not neither. An amount of 0 is
  stored as no amount.
- What the numbers mean doesn't change:
  - **Invested** without an amount means units came free. Nothing is paid, so they're growth.
  - **Sold** without an amount means units left without money back.
  - **Reward**'s amount, if any, is the reward's **value**. It's shown, but never counted as paid or
    got back: the reward is growth because it's already in the balance.
- `SCHEMA_VERSION` 5 → 6, with a frozen v5 schema and a migration that only bumps the version: every
  v5 file is valid v6 data. Stored v5 files are read as v6 and rewritten as v6 when they next
  change. A v5 app (0.1.3, 0.1.4) shown v6 data asks the user to update ("Time to update
  TrackWorth") instead of failing to read it.
- In the app: the Reward kind is offered on every tracked account (not only those with a unit).
  The popup always shows the amount (labelled _Value_ for a reward) and, with a unit, the quantity
  with "Fill in the amount, the quantity, or both."

### Consequences

- Good, because rewards, gifts and give-aways can be recorded as they happened.
- Good, because the growth figures still follow ADR-0020's rules.
- Bad, because it's another data-format bump: devices on 0.1.3/0.1.4 must update before they can
  save again (0.1.4 offers the update itself on Android, ADR-0021).
- Bad, because an entry with only an amount on an account with a unit leaves the units held lower
  than reality. The average cost then shows only when every purchase has a quantity, as before.

### Confirmation

- Tests: the schema accepts amount-only, quantity-only and both for every kind and rejects neither;
  a v5 fixture loads unchanged; a reward's value isn't counted; a gift counts as growth; the popup's
  messages and the Reward kind without a unit.

## Pros and Cons of the Options

### 1. Either may be empty, v6 (chosen)

- Good, because it's one rule the user already thinks in.
- Bad, because it needs a format bump.

### 2. A separate "gift" kind

- Good, because it's explicit.
- Bad, because it adds a fifth kind for what "Invested with no amount" already says, and still
  doesn't cover a money reward without a unit.

### 3. No version bump

- Good, because there's nothing to migrate.
- Bad, because v5 apps would show "Your data couldn't be read" instead of asking to update, which
  breaks ADR-0006.

## More Information

- Spec: [docs/product/account-performance.md](../product/account-performance.md).
