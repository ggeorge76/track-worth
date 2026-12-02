import { useId, useState } from 'react';
import { Chip } from '@/components/Chip';
import { Sheet } from '@/components/Sheet';
import { setPerformanceTracking } from '@/domain/investments';
import type { Account } from '@/domain/schema';
import { useUpdateDataFile } from '@/features/data/useDataFile';
import { Field, inputClass } from '../formParts';

const SUGGESTED_UNITS = ['g', 'units', 'coins'] as const;

/**
 * Turn growth tracking on or off for an asset account (R-G1, ADR-0020), with an optional unit
 * that adds a quantity to each investment. Turning it off keeps the entries.
 */
export function GrowthSettingsSheet({
  account,
  onClose,
}: {
  account: Account;
  onClose: () => void;
}) {
  const save = useUpdateDataFile();
  const unitId = useId();
  // Opened to turn tracking on, or to change it while on: either way it starts switched on.
  const [tracking, setTracking] = useState(true);
  const [unit, setUnit] = useState(account.performance?.unit ?? '');
  const wasTracking = account.performance !== undefined;
  const trimmed = unit.trim();
  const tooLong = trimmed.length > 12;

  const onSave = async () => {
    if (tooLong) return;
    try {
      await save.mutateAsync((file) =>
        setPerformanceTracking(file, account.id, tracking ? { unit: trimmed } : null),
      );
      onClose();
    } catch {
      // The save status banner explains what went wrong; keep the sheet open to retry.
    }
  };

  return (
    <Sheet open title="Track growth" onClose={onClose}>
      <form
        noValidate
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void onSave();
        }}
      >
        <p className="text-sm text-ink-muted">{account.name}</p>

        <label className="flex items-center justify-between gap-3 rounded-xl bg-subtle px-4 py-3 ring-1 ring-line">
          <span>
            <span className="block font-medium">Track growth</span>
            <span className="block text-sm text-ink-muted">
              Compare what you invested with what it’s worth now.
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={tracking}
            onChange={(e) => {
              setTracking(e.target.checked);
            }}
            className="h-5 w-5 shrink-0 accent-brand"
          />
        </label>

        {tracking && (
          <Field
            label="Unit (optional)"
            htmlFor={unitId}
            error={tooLong ? 'Keep the unit short, up to 12 characters.' : undefined}
          >
            <input
              id={unitId}
              className={inputClass}
              value={unit}
              placeholder="e.g. g"
              autoComplete="off"
              onChange={(e) => {
                setUnit(e.target.value);
              }}
            />
            <div className="flex flex-wrap gap-2" role="group" aria-label="Common units">
              {SUGGESTED_UNITS.map((u) => (
                <Chip
                  key={u}
                  pressed={trimmed === u}
                  onClick={() => {
                    setUnit(trimmed === u ? '' : u);
                  }}
                >
                  {u}
                </Chip>
              ))}
            </div>
            <p className="text-sm text-ink-muted">
              With a unit, each investment can record a quantity, like grams of gold or fund units.
            </p>
          </Field>
        )}

        {!tracking && wasTracking && (
          <p className="text-sm text-ink-muted">
            Your investment entries are kept, so turning it back on shows them again.
          </p>
        )}

        <button
          type="submit"
          disabled={save.isPending || tooLong}
          className="w-full rounded-xl bg-brand py-3 font-medium text-white hover:bg-brand-strong disabled:opacity-60"
        >
          {save.isPending ? 'Saving…' : 'Save'}
        </button>
      </form>
    </Sheet>
  );
}
