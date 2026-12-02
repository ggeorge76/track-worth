/**
 * Quantities (grams, units, coins) for investment entries (ADR-0020). Stored as decimal strings
 * with up to 6 places; the arithmetic uses whole millionths so sums are exact (10 + 5 + 0.2 − 3
 * is 12.2, not 12.200000000000001).
 */

export const QUANTITY_PLACES = 6;
const SCALE = 10 ** QUANTITY_PLACES;

/** "12.2" → 12_200_000. Returns null for anything that isn't a plain non-negative decimal. */
export function quantityToMicros(quantity: string): number | null {
  const match = /^(\d{1,9})(?:\.(\d{1,6}))?$/.exec(quantity.trim());
  if (!match) return null;
  const [, whole = '0', fraction = ''] = match;
  return Number(whole) * SCALE + Number(fraction.padEnd(QUANTITY_PLACES, '0'));
}

/** 12_200_000 → "12.2" (no trailing zeros; negatives keep their sign). */
export function microsToQuantity(micros: number): string {
  const sign = micros < 0 ? '-' : '';
  const abs = Math.abs(micros);
  const whole = Math.floor(abs / SCALE);
  const fraction = String(abs % SCALE)
    .padStart(QUANTITY_PLACES, '0')
    .replace(/0+$/, '');
  return `${sign}${String(whole)}${fraction ? `.${fraction}` : ''}`;
}

/**
 * Parse what the user typed ("12.5", "0,15", " 3 ") into a stored quantity string, or null if
 * it isn't a positive number with at most 6 decimal places.
 */
export function parseQuantityInput(input: string): string | null {
  const micros = quantityToMicros(input.trim().replace(',', '.'));
  return micros && micros > 0 ? microsToQuantity(micros) : null;
}
