import type { ReactNode } from 'react';
import { PencilIcon } from '@/components/icons';
import { formatIsoDate } from '@/domain/dates';
import { formatMoney, formatPercent, formatSignedMoney } from '@/domain/money';
import type { Performance, PerYear } from '@/domain/performance';
import { microsToQuantity } from '@/domain/quantity';

const tone = (n: number) => (n > 0 ? 'text-positive' : n < 0 ? 'text-negative' : 'text-ink');
const chipTone = (n: number) =>
  n > 0
    ? 'bg-positive-soft text-positive'
    : n < 0
      ? 'bg-negative-soft text-negative'
      : 'bg-subtle text-ink-soft';

/** A labelled figure: the label above, the value large enough to find at a glance. */
function Tile({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl bg-subtle px-3 py-2.5">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="mt-0.5 text-base font-semibold tabular-nums text-ink">{children}</dd>
    </div>
  );
}

function Chip({ value, label }: { value: number; label: string }) {
  return (
    <span
      className={`rounded-full px-2.5 py-1 text-sm font-semibold tabular-nums ${chipTone(value)}`}
    >
      {formatPercent(value)} <span className="font-normal">{label}</span>
    </span>
  );
}

function perYearNote(perYear: PerYear): string | null {
  if (perYear.status === 'too-soon') return `Per year shows from ${formatIsoDate(perYear.from)}`;
  return null;
}

/**
 * How a tracked account is doing (R-G3–R-G6, ADR-0020): growth as an amount, % in total and per
 * year, then each figure behind it in its own labelled tile (paid, worth, got back; with a unit,
 * holding, average cost and today's value per unit). When there's no figure it says why.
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
  const units = p.status !== 'no-entries' && unit ? p.units : undefined;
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
          <p
            className={`mt-1 text-3xl font-bold tracking-tight tabular-nums ${tone(p.growthMinor)}`}
          >
            {formatSignedMoney(p.growthMinor, currency)}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {p.growthPercent !== null && <Chip value={p.growthPercent} label="total" />}
            {p.perYear.status === 'ok' && <Chip value={p.perYear.percent} label="a year" />}
          </div>
          <p className="mt-2 text-sm text-ink-muted">
            {[perYearNote(p.perYear), `Since ${formatIsoDate(p.since)}`]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </>
      )}

      {p.status !== 'no-entries' && (
        // Two columns so what you compare sits side by side: paid | worth, avg cost | now. A tile
        // left alone at the end spans both columns.
        <dl className="mt-4 grid grid-cols-2 gap-2 [&>*:last-child:nth-child(odd)]:col-span-2">
          <Tile label="Paid">{formatMoney(p.paidMinor, currency)}</Tile>
          {p.status === 'ok' && (
            <Tile label="Worth now">{formatMoney(p.valueMinor, currency)}</Tile>
          )}
          {units?.averageCostMinor != null && (
            <Tile label={`Avg cost per ${String(unit)}`}>
              {formatMoney(units.averageCostMinor, currency)}
            </Tile>
          )}
          {units?.valuePerUnitMinor != null && (
            <Tile label={`Now per ${String(unit)}`}>
              {formatMoney(units.valuePerUnitMinor, currency)}
            </Tile>
          )}
          {units && (
            <Tile label="Holding">
              {microsToQuantity(units.heldMicros)} {unit}
            </Tile>
          )}
          {p.gotBackMinor > 0 && (
            <Tile label="Got back">{formatMoney(p.gotBackMinor, currency)}</Tile>
          )}
        </dl>
      )}
    </section>
  );
}
