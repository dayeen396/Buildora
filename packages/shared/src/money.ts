import { Decimal } from 'decimal.js';

/**
 * Isolated Decimal constructor configured for ERP financial arithmetic:
 * - 34 significant digits (IEEE 754 decimal128 equivalent, safely exceeds NUMERIC(19,6))
 * - ROUND_HALF_UP (half away from zero)
 */
export const MoneyDecimal = Decimal.clone({
  precision: 34,
  rounding: Decimal.ROUND_HALF_UP,
});

export type DecimalInput = string | number | Decimal;

export const MONEY_SCALE = 2;
export const RATE_SCALE = 6;

const STRICT_DECIMAL_PATTERN = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;

function toDecimal(value: DecimalInput, label = 'value'): Decimal {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new Error(`Invalid finite number for ${label}`);
    }
    return new MoneyDecimal(value.toString());
  }

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!STRICT_DECIMAL_PATTERN.test(trimmed)) {
      throw new Error(`Invalid decimal string for ${label}: "${value}"`);
    }
    return new MoneyDecimal(trimmed);
  }

  if (value instanceof Decimal) {
    if (!value.isFinite()) {
      throw new Error(`Invalid finite Decimal for ${label}`);
    }
    return new MoneyDecimal(value.toFixed());
  }

  throw new Error(`Unsupported decimal input for ${label}`);
}

function normalizeNegativeZero(formatted: string): string {
  return /^-0(?:\.0+)?$/.test(formatted) ? formatted.slice(1) : formatted;
}

/**
 * Rounds a monetary value using HALF_UP (half away from zero) to 2 decimal places
 * and returns a canonical decimal string (e.g. "1234.50").
 * Normalizes "-0.00" to "0.00".
 */
export function roundMoney(value: DecimalInput): string {
  const dec = toDecimal(value, 'amount');
  const rounded = dec.toDecimalPlaces(MONEY_SCALE, Decimal.ROUND_HALF_UP);
  return normalizeNegativeZero(rounded.toFixed(MONEY_SCALE));
}

/**
 * Allocates `total` across `weights` using the Largest Remainder (Hamilton) method
 * at 2-decimal cent precision so that the returned parts ALWAYS sum exactly to `roundMoney(total)`.
 */
export function allocateLargestRemainder(
  total: DecimalInput,
  weights: readonly DecimalInput[],
): string[] {
  if (weights.length === 0) {
    throw new Error('allocateLargestRemainder requires at least one weight');
  }

  const totalRounded = new MoneyDecimal(roundMoney(total));
  const isNegative = totalRounded.isNegative();
  const absTotalCents = totalRounded.abs().mul(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);

  const parsedWeights = weights.map((w, idx) => {
    const dec = toDecimal(w, `weights[${idx}]`);
    if (dec.isNegative()) {
      throw new Error(`Weight at index ${idx} must be non-negative`);
    }
    return dec;
  });

  const weightSum = parsedWeights.reduce((acc, w) => acc.plus(w), new MoneyDecimal(0));
  if (weightSum.lte(0)) {
    throw new Error('Sum of weights must be greater than zero');
  }

  const shares = parsedWeights.map((weight, index) => {
    const exactCents = absTotalCents.mul(weight).div(weightSum);
    const floorCents = exactCents.floor();
    const remainder = exactCents.minus(floorCents);
    return { index, floorCents, remainder };
  });

  const floorSum = shares.reduce((acc, item) => acc.plus(item.floorCents), new MoneyDecimal(0));
  const leftoverCents = absTotalCents.minus(floorSum).toNumber();

  // Sort deterministically by largest remainder descending, then original index ascending
  const ranked = [...shares].sort((a, b) => {
    const cmp = b.remainder.comparedTo(a.remainder);
    return cmp !== 0 ? cmp : a.index - b.index;
  });

  const finalCents = shares.map((s) => s.floorCents);
  for (let i = 0; i < leftoverCents; i += 1) {
    const target = ranked[i];
    if (target) {
      finalCents[target.index] = finalCents[target.index]!.plus(1);
    }
  }

  return finalCents.map((cents) => {
    const signed = isNegative ? cents.neg() : cents;
    const formatted = signed.div(100).toFixed(MONEY_SCALE);
    return normalizeNegativeZero(formatted);
  });
}

export interface ParseDecimalOptions {
  scale?: number;
  allowNegative?: boolean;
  allowGroupingCommas?: boolean;
}

/**
 * Parses a user-supplied or wire decimal string into a canonical decimal string.
 * Rejects floating-point artifacts, scientific notation, and malformed strings.
 */
export function parseDecimalString(input: string, options: ParseDecimalOptions = {}): string {
  const { scale, allowNegative = true, allowGroupingCommas = true } = options;

  let cleaned = input.trim();
  if (cleaned.length === 0) {
    throw new Error('Decimal string cannot be empty');
  }

  if (allowGroupingCommas && cleaned.includes(',')) {
    const commaPattern = /^[+-]?\d{1,3}(?:,\d{3})*(?:\.\d+)?$/;
    if (!commaPattern.test(cleaned)) {
      throw new Error(`Invalid grouped decimal string: "${input}"`);
    }
    cleaned = cleaned.replaceAll(',', '');
  }

  const dec = toDecimal(cleaned, 'decimalString');
  if (!allowNegative && dec.isNegative()) {
    throw new Error(`Negative value is not allowed: "${input}"`);
  }

  if (scale !== undefined) {
    const rounded = dec.toDecimalPlaces(scale, Decimal.ROUND_HALF_UP);
    return normalizeNegativeZero(rounded.toFixed(scale));
  }

  return normalizeNegativeZero(dec.toFixed());
}

export interface FormatDecimalOptions {
  scale?: number;
  groupSeparator?: boolean;
  currencyPrefix?: string;
}

/**
 * Formats a decimal value as a string without ever converting to a JS float.
 */
export function formatDecimalString(
  value: DecimalInput,
  options: FormatDecimalOptions = {},
): string {
  const { scale = MONEY_SCALE, groupSeparator = true, currencyPrefix } = options;
  const dec = toDecimal(value, 'formatValue').toDecimalPlaces(scale, Decimal.ROUND_HALF_UP);
  const fixed = normalizeNegativeZero(dec.toFixed(scale));

  const isNegative = fixed.startsWith('-');
  const unsigned = isNegative ? fixed.slice(1) : fixed;
  const [integerPart = '0', fractionalPart] = unsigned.split('.');

  const groupedInt = groupSeparator
    ? integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    : integerPart;

  const formattedNumber =
    fractionalPart !== undefined ? `${groupedInt}.${fractionalPart}` : groupedInt;

  const sign = isNegative ? '-' : '';
  const prefix = currencyPrefix ? `${currencyPrefix} ` : '';
  return `${sign}${prefix}${formattedNumber}`;
}

export function sumMoney(values: readonly DecimalInput[]): string {
  const total = values.reduce<Decimal>(
    (acc, val) => acc.plus(toDecimal(val, 'sumMoney item')),
    new MoneyDecimal(0),
  );
  return roundMoney(total);
}

export function compareMoney(a: DecimalInput, b: DecimalInput): -1 | 0 | 1 {
  const cmp = toDecimal(a, 'a').comparedTo(toDecimal(b, 'b'));
  return cmp < 0 ? -1 : cmp > 0 ? 1 : 0;
}
