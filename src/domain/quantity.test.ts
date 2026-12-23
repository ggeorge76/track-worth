import { microsToQuantity, parseQuantityInput, quantityToMicros } from './quantity';

describe('quantities', () => {
  it('converts between stored strings and millionths exactly', () => {
    expect(quantityToMicros('12.2')).toBe(12_200_000);
    expect(quantityToMicros('0.000001')).toBe(1);
    expect(quantityToMicros('7')).toBe(7_000_000);
    expect(quantityToMicros('abc')).toBeNull();
    expect(quantityToMicros('1.1234567')).toBeNull();
    expect(microsToQuantity(12_200_000)).toBe('12.2');
    expect(microsToQuantity(7_000_000)).toBe('7');
    expect(microsToQuantity(1)).toBe('0.000001');
    expect(microsToQuantity(-3_500_000)).toBe('-3.5');
  });

  it('sums without float drift', () => {
    const sum = ['10', '5', '0.2'].reduce((total, q) => total + (quantityToMicros(q) ?? 0), 0);
    expect(microsToQuantity(sum - (quantityToMicros('3') ?? 0))).toBe('12.2');
  });

  it('parses what the user typed', () => {
    expect(parseQuantityInput(' 12.50 ')).toBe('12.5');
    expect(parseQuantityInput('0,15')).toBe('0.15');
    expect(parseQuantityInput('0')).toBeNull();
    expect(parseQuantityInput('-1')).toBeNull();
    expect(parseQuantityInput('')).toBeNull();
    expect(parseQuantityInput('1.1234567')).toBeNull();
    // As typed on a phone keypad: a bare leading or trailing point.
    expect(parseQuantityInput('.0065')).toBe('0.0065');
    expect(parseQuantityInput(',5')).toBe('0.5');
    expect(parseQuantityInput('5.')).toBe('5');
    expect(parseQuantityInput('.')).toBeNull();
  });
});
