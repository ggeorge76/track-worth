import { useState } from 'react';
import { formatIsoDate } from '@/domain/dates';
import { formatMoney } from '@/domain/money';
import type { InvestmentEntry } from '@/domain/schema';
import { INVESTMENT_LABELS } from './investmentText';

const COLLAPSED = 3;

/** Newest-first investment entries (R-G2); short by default, all on demand. */
export function InvestmentList({
  entries,
  currency,
  unit,
  onAdd,
  onEdit,
}: {
  entries: readonly InvestmentEntry[];
  currency: string;
  unit: string | undefined;
  onAdd: () => void;
  onEdit: (entry: InvestmentEntry) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? entries : entries.slice(0, COLLAPSED);

  return (
    <section aria-labelledby="investments-heading" className="mt-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="investments-heading" className="text-lg font-medium">
          Investments
        </h2>
        <button
          type="button"
          onClick={onAdd}
          className="rounded-full bg-brand-soft px-3 py-1 text-sm font-semibold text-brand-ink hover:bg-brand hover:text-white"
        >
          Add investment
        </button>
      </div>
      {entries.length > 0 && (
        <div className="mt-3 overflow-hidden rounded-2xl bg-surface shadow-sm ring-1 ring-line">
          <ul className="divide-y divide-line">
            {visible.map((entry) => {
              const money =
                entry.amountMinor === undefined ? '' : formatMoney(entry.amountMinor, currency);
              const quantity = entry.quantity && unit ? `${entry.quantity} ${unit}` : '';
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onEdit(entry);
                    }}
                    aria-label={`Edit ${INVESTMENT_LABELS[entry.type].toLocaleLowerCase()} on ${formatIsoDate(entry.date)}: ${[money, quantity].filter(Boolean).join(', ')}`}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-canvas"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm text-ink-soft">
                        {formatIsoDate(entry.date)} · {INVESTMENT_LABELS[entry.type]}
                      </span>
                      {entry.note && (
                        <span className="block truncate text-sm text-ink-muted">{entry.note}</span>
                      )}
                    </span>
                    <span className="shrink-0 text-right tabular-nums">
                      {money && <span className="block">{money}</span>}
                      {quantity && (
                        <span className={money ? 'block text-sm text-ink-muted' : 'block'}>
                          {entry.type === 'sold' ? '−' : '+'}
                          {quantity}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {entries.length > COLLAPSED && (
            <button
              type="button"
              aria-expanded={showAll}
              onClick={() => {
                setShowAll(!showAll);
              }}
              className="w-full border-t border-line py-3 text-sm font-medium text-ink-soft hover:bg-canvas"
            >
              {showAll ? 'Show less' : `See all ${String(entries.length)} entries`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
