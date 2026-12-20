import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  allocateLargestRemainder,
  compareMoney,
  formatDecimalString,
  parseDecimalString,
  roundMoney,
  sumMoney,
} from './money.js';

describe('roundMoney', () => {
  it('rounds half-up edge cases correctly', () => {
    expect(roundMoney('0.005')).toBe('0.01');
    expect(roundMoney('1.005')).toBe('1.01');
    expect(roundMoney('2.015')).toBe('2.02');
    expect(roundMoney('0.004')).toBe('0.00');
    expect(roundMoney('0.0049999')).toBe('0.00');
    expect(roundMoney('1.005000')).toBe('1.01');
  });

  it('rounds negative numbers symmetrically half away from zero', () => {
    expect(roundMoney('-0.005')).toBe('-0.01');
    expect(roundMoney('-1.005')).toBe('-1.01');
    expect(roundMoney('-0.004')).toBe('0.00');
    expect(roundMoney('-0.00')).toBe('0.00');
  });

  it('handles large NUMERIC(19,2) boundary values without floating-point precision loss', () => {
    expect(roundMoney('99999999999999999.99')).toBe('99999999999999999.99');
    expect(roundMoney('99999999999999999.994')).toBe('99999999999999999.99');
    expect(roundMoney('99999999999999999.995')).toBe('100000000000000000.00');
    expect(roundMoney('-99999999999999999.995')).toBe('-100000000000000000.00');
    expect(roundMoney('12345678901234567.895')).toBe('12345678901234567.90');
  });

  it('rejects malformed or non-finite inputs', () => {
    expect(() => roundMoney('')).toThrow();
    expect(() => roundMoney('abc')).toThrow();
    expect(() => roundMoney('1e5')).toThrow();
    expect(() => roundMoney(Number.NaN)).toThrow();
    expect(() => roundMoney(Number.POSITIVE_INFINITY)).toThrow();
  });
});

describe('allocateLargestRemainder', () => {
  it('splits 100.00 three ways equally so parts sum exactly to 100.00', () => {
    const parts = allocateLargestRemainder('100.00', [1, 1, 1]);
    expect(parts).toEqual(['33.34', '33.33', '33.33']);
    expect(sumMoney(parts)).toBe('100.00');
  });

  it('handles negative totals and zero weights', () => {
    const negParts = allocateLargestRemainder('-100.00', [1, 1, 1]);
    expect(negParts).toEqual(['-33.34', '-33.33', '-33.33']);
    expect(sumMoney(negParts)).toBe('-100.00');

    const withZero = allocateLargestRemainder('10.00', [0, 1, 2]);
    expect(withZero).toEqual(['0.00', '3.33', '6.67']);
    expect(sumMoney(withZero)).toBe('10.00');
  });

  it('property test: allocated parts always sum exactly to rounded total for arbitrary inputs', () => {
    const moneyCentsArb = fc.bigInt({ min: -10_000_000_000_000n, max: 10_000_000_000_000n });
    const weightsArb = fc
      .array(fc.integer({ min: 0, max: 1_000_000 }), { minLength: 1, maxLength: 20 })
      .filter((ws) => ws.some((w) => w > 0));

    fc.assert(
      fc.property(moneyCentsArb, weightsArb, (cents, weights) => {
        const sign = cents < 0n ? '-' : '';
        const abs = cents < 0n ? -cents : cents;
        const intPart = abs / 100n;
        const fracPart = (abs % 100n).toString().padStart(2, '0');
        const totalStr = `${sign}${intPart}.${fracPart}`;

        const parts = allocateLargestRemainder(totalStr, weights);
        expect(parts).toHaveLength(weights.length);
        expect(sumMoney(parts)).toBe(roundMoney(totalStr));

        // Zero weights must always receive 0.00
        weights.forEach((w, idx) => {
          if (w === 0) {
            expect(parts[idx]).toBe('0.00');
          }
        });
      }),
      { numRuns: 500 },
    );
  });

  it('property test: splitting 100.00 three ways with random positive weights always sums to 100.00', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000 }),
        fc.integer({ min: 1, max: 100_000 }),
        fc.integer({ min: 1, max: 100_000 }),
        (w1, w2, w3) => {
          const parts = allocateLargestRemainder('100.00', [w1, w2, w3]);
          expect(parts).toHaveLength(3);
          expect(sumMoney(parts)).toBe('100.00');
        },
      ),
      { numRuns: 500 },
    );
  });
});

describe('parseDecimalString & formatDecimalString', () => {
  it('parses canonical and comma-grouped strings without float conversion', () => {
    expect(parseDecimalString(' 1,234,567.895 ', { scale: 2 })).toBe('1234567.90');
    expect(parseDecimalString('-0.00', { scale: 2 })).toBe('0.00');
    expect(parseDecimalString('0.123456', { scale: 6 })).toBe('0.123456');
    expect(() => parseDecimalString('-5.00', { allowNegative: false })).toThrow();
    expect(() => parseDecimalString('12,34.56')).toThrow();
  });

  it('formats money strings cleanly with grouping and currency prefix', () => {
    expect(formatDecimalString('1234567.895')).toBe('1,234,567.90');
    expect(formatDecimalString('-1234.5', { currencyPrefix: 'BDT' })).toBe('-BDT 1,234.50');
    expect(formatDecimalString('1000', { groupSeparator: false })).toBe('1000.00');
    expect(compareMoney('10.00', '10.000')).toBe(0);
    expect(compareMoney('9.99', '10.00')).toBe(-1);
  });
});
