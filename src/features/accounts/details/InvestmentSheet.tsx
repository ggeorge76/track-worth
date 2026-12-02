import { useId, useState } from 'react';
import { Segmented } from '@/components/Segmented';
import { Sheet } from '@/components/Sheet';
import { formatIsoDate } from '@/domain/dates';
import { addInvestment, updateInvestment, type InvestmentInput } from '@/domain/investments';
import { formatAmountInput, parseMoneyInput } from '@/domain/money';
import { parseQuantityInput } from '@/domain/quantity';
import type { Account, InvestmentEntry, InvestmentType } from '@/domain/schema';
import { useUpdateDataFile } from '@/features/data/useDataFile';
import { Field, inputClass } from '../formParts';
import {
  AMOUNT_LABELS,
  INVESTMENT_HINTS,
  INVESTMENT_LABELS,
  INVESTMENT_SHORT_LABELS,
} from './investmentText';

const KINDS: readonly InvestmentType[] = ['invested', 'sold', 'paid-out', 'reward'];

/**
 * Add or edit an investment entry (R-G2): kind, date, amount (not for rewards), quantity (when the
 * account has a unit; required for rewards) and a note. Mounted only while open.
 */
export function InvestmentSheet({
  account,
  today,
  initial,
  onSaved,
  onDelete,
  onClose,
}: {
  account: Account;
  today: string;
  initial?: InvestmentEntry | undefined;
  /** After a successful save, with what was saved (the page may offer to update the balance). */
  onSaved: (saved: { type: InvestmentType; date: string }) => void;
  /** When editing: delete the entry (the page offers Undo). */
  onDelete?: ((entry: InvestmentEntry) => void) | undefined;
  onClose: () => void;
}) {
  const save = useUpdateDataFile();
  const ids = { date: useId(), amount: useId(), quantity: useId(), note: useId() };
  const unit = account.performance?.unit;
  const [type, setType] = useState<InvestmentType>(initial?.type ?? 'invested');
  const [date, setDate] = useState(initial?.date ?? today);
  const [amount, setAmount] = useState(
    initial?.amountMinor === undefined
      ? ''
      : formatAmountInput(initial.amountMinor, account.currency),
  );
  const [quantity, setQuantity] = useState(initial?.quantity ?? '');
  const [note, setNote] = useState(initial?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const isReward = type === 'reward';
  const showQuantity = unit !== undefined;
  // A reward is recorded as a quantity, so it's offered only with a unit (or when editing one).
  const kinds = KINDS.filter((k) => k !== 'reward' || showQuantity || initial?.type === 'reward');

  /** The entry to save, or a plain-language reason it can't be saved yet. */
  const check = (): { ok: true; input: InvestmentInput } | { ok: false; error: string } => {
    if (!date || date > today) return { ok: false, error: 'Pick a date that isn’t in the future.' };
    let amountMinor: number | undefined;
    if (!isReward) {
      if (amount.trim().startsWith('-'))
        return { ok: false, error: 'Type the amount without a minus sign.' };
      const parsed = parseMoneyInput(amount.trim(), account.currency);
      if (parsed === null || parsed <= 0)
        return { ok: false, error: 'Enter an amount more than 0, like 1,234.50.' };
      amountMinor = parsed;
    }
    let stored: string | undefined;
    if (showQuantity && quantity.trim() !== '') {
      const parsed = parseQuantityInput(quantity);
      if (parsed === null)
        return { ok: false, error: 'Enter a quantity more than 0, like 0.15 (up to 6 decimals).' };
      stored = parsed;
    }
    if (isReward && stored === undefined) {
      return {
        ok: false,
        error: showQuantity
          ? `Enter how much was added, in ${unit}.`
          : 'A reward is recorded as a quantity. Set a unit in the growth settings first.',
      };
    }
    return {
      ok: true,
      input: { accountId: account.id, date, type, amountMinor, quantity: stored, note },
    };
  };

  const onSave = async () => {
    const result = check();
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setError(null);
    const { input } = result;
    try {
      await save.mutateAsync((file, opts) =>
        initial
          ? updateInvestment(file, initial.id, input, opts)
          : addInvestment(file, input, opts),
      );
      onSaved({ type: input.type, date: input.date });
      onClose();
    } catch {
      // The save status banner explains what went wrong; keep the sheet open to retry.
    }
  };

  return (
    <Sheet open title={initial ? 'Edit investment' : 'Add investment'} onClose={onClose}>
      <form
        noValidate
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void onSave();
        }}
      >
        <p className="text-sm text-ink-muted">{account.name}</p>

        <div className="space-y-1.5">
          <Segmented
            label="Kind"
            value={type}
            options={kinds.map((k) => ({
              value: k,
              label: INVESTMENT_SHORT_LABELS[k],
              ariaLabel: INVESTMENT_LABELS[k],
            }))}
            onChange={setType}
          />
          <p className="text-sm text-ink-muted">{INVESTMENT_HINTS[type]}</p>
        </div>

        <Field label="Date" htmlFor={ids.date}>
          <input
            id={ids.date}
            type="date"
            className={inputClass}
            value={date}
            max={today}
            onChange={(e) => {
              setDate(e.target.value);
            }}
          />
        </Field>

        {!isReward && (
          <Field label={`${AMOUNT_LABELS[type]} (${account.currency})`} htmlFor={ids.amount}>
            <input
              id={ids.amount}
              className={inputClass}
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(e) => {
                setAmount(e.target.value);
              }}
            />
          </Field>
        )}

        {showQuantity && (
          <Field
            label={isReward ? `Quantity added (${unit})` : `Quantity (${unit}, optional)`}
            htmlFor={ids.quantity}
          >
            <input
              id={ids.quantity}
              className={inputClass}
              inputMode="decimal"
              autoComplete="off"
              value={quantity}
              onChange={(e) => {
                setQuantity(e.target.value);
              }}
            />
          </Field>
        )}

        <Field label="Note (optional)" htmlFor={ids.note}>
          <input
            id={ids.note}
            className={inputClass}
            maxLength={500}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
            }}
          />
        </Field>

        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={save.isPending}
          className="w-full rounded-xl bg-brand py-3 font-medium text-white hover:bg-brand-strong disabled:opacity-60"
        >
          {save.isPending ? 'Saving…' : 'Save'}
        </button>

        {initial && onDelete && (
          <div className="border-t border-line pt-4 text-center">
            {confirmingDelete ? (
              <div role="group" aria-label="Confirm delete" className="space-y-3">
                <p className="text-sm text-ink-soft">
                  Delete this {INVESTMENT_LABELS[initial.type].toLocaleLowerCase()} entry from{' '}
                  {formatIsoDate(initial.date)}?
                </p>
                <div className="flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingDelete(false);
                    }}
                    className="rounded-xl border border-line-strong px-4 py-2 text-sm"
                  >
                    Keep it
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDelete(initial);
                      onClose();
                    }}
                    className="rounded-xl bg-danger px-4 py-2 text-sm font-medium text-white hover:bg-danger"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setConfirmingDelete(true);
                }}
                className="text-sm font-medium text-danger hover:underline"
              >
                Delete this entry
              </button>
            )}
          </div>
        )}
      </form>
    </Sheet>
  );
}
