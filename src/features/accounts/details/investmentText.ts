import type { InvestmentType } from '@/domain/schema';

/** The app's words for each kind of investment entry (spec: account-performance.md). */
export const INVESTMENT_LABELS: Record<InvestmentType, string> = {
  invested: 'Invested',
  sold: 'Sold / redeemed',
  'paid-out': 'Paid out to me',
  reward: 'Reward',
};

/** Short labels for the kind picker, which has to fit a phone screen. */
export const INVESTMENT_SHORT_LABELS: Record<InvestmentType, string> = {
  invested: 'Invested',
  sold: 'Sold',
  'paid-out': 'Paid out',
  reward: 'Reward',
};

/** What each kind means, shown under the picker. */
export const INVESTMENT_HINTS: Record<InvestmentType, string> = {
  invested: 'Money you put in.',
  sold: 'Sold or redeemed: money you got back.',
  'paid-out': 'Money it paid you, like interest credited to your bank.',
  reward: 'Added at no cost, like interest, a bonus or a gift. Its value isn’t counted as paid.',
};

/** The amount field's label per kind. A reward's amount is only its value (ADR-0022). */
export const AMOUNT_LABELS: Record<InvestmentType, string> = {
  invested: 'Amount paid',
  sold: 'Amount received',
  'paid-out': 'Amount paid out',
  reward: 'Value',
};
