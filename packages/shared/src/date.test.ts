import { describe, expect, it } from 'vitest';

import {
  businessDateToUtcRange,
  DEFAULT_BUSINESS_TIMEZONE,
  formatBusinessDateTime,
  isValidBusinessDate,
  toBusinessDate,
  todayInBusinessTz,
} from './date.js';

describe('business timezone date helpers (Asia/Dhaka)', () => {
  it('defaults to Asia/Dhaka', () => {
    expect(DEFAULT_BUSINESS_TIMEZONE).toBe('Asia/Dhaka');
  });

  it('converts UTC timestamps across midnight into Asia/Dhaka (UTC+06:00) calendar dates', () => {
    // 2026-03-14 18:30:00Z is 2026-03-15 00:30:00 in Asia/Dhaka
    const utcTimestamp = new Date('2026-03-14T18:30:00.000Z');
    expect(toBusinessDate(utcTimestamp)).toBe('2026-03-15');
    expect(todayInBusinessTz(DEFAULT_BUSINESS_TIMEZONE, utcTimestamp)).toBe('2026-03-15');
    expect(formatBusinessDateTime(utcTimestamp)).toBe('2026-03-15 00:30:00');
  });

  it('validates real Gregorian calendar dates', () => {
    expect(isValidBusinessDate('2024-02-29')).toBe(true);
    expect(isValidBusinessDate('2025-02-29')).toBe(false);
    expect(isValidBusinessDate('2026-04-31')).toBe(false);
    expect(isValidBusinessDate('2026-13-01')).toBe(false);
    expect(() => toBusinessDate('2026-02-30')).toThrow();
  });

  it('computes exact UTC bounds for an Asia/Dhaka business day', () => {
    const { start, endExclusive } = businessDateToUtcRange('2026-03-15');
    expect(start.toISOString()).toBe('2026-03-14T18:00:00.000Z');
    expect(endExclusive.toISOString()).toBe('2026-03-15T18:00:00.000Z');
  });
});
