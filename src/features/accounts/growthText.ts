import type { GrowthMode } from '@/domain/accountList';
import { formatPercent } from '@/domain/money';
import type { PerYear } from '@/domain/performance';

export interface GrowthFigure {
  text: string;
  /** For screen readers: what the figure means. */
  label: string;
  tone: 'positive' | 'negative' | 'neutral';
}

const toneOf = (n: number): GrowthFigure['tone'] =>
  n > 0 ? 'positive' : n < 0 ? 'negative' : 'neutral';

/**
 * The growth figure to show in the list (R-G7/R-G8): total % or % a year. Null when there's no
 * figure for that mode; the account page explains why.
 */
export function growthFigure(
  mode: GrowthMode,
  growthPercent: number | null,
  perYear: PerYear,
): GrowthFigure | null {
  if (mode === 'per-year') {
    if (perYear.status !== 'ok') return null;
    return {
      text: `${formatPercent(perYear.percent)}/yr`,
      label: `Growth ${formatPercent(perYear.percent)} a year`,
      tone: toneOf(perYear.percent),
    };
  }
  if (growthPercent === null) return null;
  return {
    text: formatPercent(growthPercent),
    label: `Growth ${formatPercent(growthPercent)}`,
    tone: toneOf(growthPercent),
  };
}

export const TONE_CLASS: Record<GrowthFigure['tone'], string> = {
  positive: 'text-positive',
  negative: 'text-negative',
  neutral: 'text-ink-muted',
};
