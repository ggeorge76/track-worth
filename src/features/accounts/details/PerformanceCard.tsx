import { PencilIcon } from '@/components/icons';
import { formatIsoDate } from '@/domain/dates';
import { formatMoney, formatPercent, formatSignedMoney } from '@/domain/money';
import type { Performance, Units } from '@/domain/performance';
import { microsToQuantity } from '@/domain/quantity';

const tone = (n: number) => (n > 0 ? 'text-positive' : n < 0 ? 'text-negative' : '');

function UnitsLine({ units, unit, currency }: { units: Units; unit: string; currency: string }) {
  const parts = [`${microsToQuantity(units.heldMicros)} ${unit}`];
  if (units.averageCostMinor !== null)
    parts.push(`avg cost ${formatMoney(units.averageCostMinor, currency)}/${unit}`);
  if (units.valuePerUnitMinor !== null)
    parts.push(`now ${formatMoney(units.valuePerUnitMinor, currency)}/${unit}`);
  return <p className="mt-1 text-sm text-ink-muted tabular-nums">{parts.join(' · ')}</p>;
}

/**
 * How a tracked account is doing (R-G3–R-G6, ADR-0020): growth as an amount and %, per year once
 * the first entry is a year old, and the money behind it. When there's no figure it says why.
 */
export function PerformanceCard({
  performance,
  currency,
  unit,
  onSettings,
}: {
  performance: Performance;
  currency: string;
  unit: string | undefined;
  onSettings: () => void;
}) {
  const p = performance;
  return (
    <section
      aria-labelledby="growth-heading"
      className="mt-4 rounded-2xl bg-surface p-4 shadow-sm ring-1 ring-line"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id="growth-heading" className="text-sm font-medium text-ink-muted">
          Growth
        </h2>
        <button
          type="button"
          onClick={onSettings}
          aria-label="Growth settings"
          title="Growth settings"
          className="flex h-8 w-8 items-center justify-center rounded-full bg-subtle text-ink-muted hover:bg-muted"
        >
          <PencilIcon width={16} height={16} />
        </button>
      </div>

      {p.status === 'no-entries' && (
        <p className="mt-1 text-ink-soft">Add what you’ve invested to see how it’s growing.</p>
      )}
      {p.status === 'no-balance' && (
        <p className="mt-1 text-ink-soft">Add a balance to see growth.</p>
      )}
      {p.status === 'stale-balance' && (
        <p className="mt-1 text-ink-soft">
          Your latest balance ({formatIsoDate(p.balanceDate)}) is older than your last purchase or
          sale ({formatIsoDate(p.entryDate)}). Update the balance to see growth.
        </p>
      )}

      {p.status === 'ok' && (
        <>
          <p className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className={`text-2xl font-semibold tabular-nums ${tone(p.growthMinor)}`}>
              {formatSignedMoney(p.growthMinor, currency)}
            </span>
            {p.growthPercent !== null && (
              <span className={`text-lg tabular-nums ${tone(p.growthPercent)}`}>
                {formatPercent(p.growthPercent)}
              </span>
            )}
          </p>
          <p className="text-sm text-ink-soft tabular-nums">
            {p.perYear.status === 'ok' && `${formatPercent(p.perYear.percent)} a year`}
            {p.perYear.status === 'too-soon' &&
              `Per year shows from ${formatIsoDate(p.perYear.from)}`}
            {p.perYear.status !== 'unavailable' && ` · since ${formatIsoDate(p.since)}`}
            {p.perYear.status === 'unavailable' && `Since ${formatIsoDate(p.since)}`}
          </p>
        </>
      )}

      {p.status !== 'no-entries' && (
        <p className="mt-3 text-sm text-ink-muted tabular-nums">
          Paid {formatMoney(p.paidMinor, currency)}
          {p.gotBackMinor > 0 && ` · Got back ${formatMoney(p.gotBackMinor, currency)}`}
          {p.status === 'ok' && ` · Worth ${formatMoney(p.valueMinor, currency)}`}
        </p>
      )}
      {p.status !== 'no-entries' && p.units && unit && (
        <UnitsLine units={p.units} unit={unit} currency={currency} />
      )}
    </section>
  );
}
