export const DEFAULT_BUSINESS_TIMEZONE = 'Asia/Dhaka';

const BUSINESS_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Validates that a string is a real Gregorian calendar date in YYYY-MM-DD format.
 */
export function isValidBusinessDate(value: string): boolean {
  const match = BUSINESS_DATE_REGEX.exec(value);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) return false;

  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

/**
 * Returns today's calendar date (YYYY-MM-DD) in the configured business timezone (default: Asia/Dhaka).
 */
export function todayInBusinessTz(
  timeZone: string = DEFAULT_BUSINESS_TIMEZONE,
  now: Date = new Date(),
): string {
  return toBusinessDate(now, timeZone);
}

/**
 * Converts a Date or ISO timestamp into a YYYY-MM-DD calendar date in the business timezone.
 * If already a valid YYYY-MM-DD business date string, returns it unchanged.
 */
export function toBusinessDate(
  input: Date | string,
  timeZone: string = DEFAULT_BUSINESS_TIMEZONE,
): string {
  if (typeof input === 'string' && BUSINESS_DATE_REGEX.test(input)) {
    if (!isValidBusinessDate(input)) {
      throw new Error(`Invalid business calendar date: "${input}"`);
    }
    return input;
  }

  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date input: "${String(input)}"`);
  }

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });

  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value;
  const month = parts.find((p) => p.type === 'month')?.value;
  const day = parts.find((p) => p.type === 'day')?.value;

  if (!year || !month || !day) {
    throw new Error(`Failed to format business date for timezone "${timeZone}"`);
  }

  return `${year}-${month}-${day}`;
}

/**
 * Formats a Date or ISO timestamp as "YYYY-MM-DD HH:mm:ss" in the business timezone.
 */
export function formatBusinessDateTime(
  input: Date | string,
  timeZone: string = DEFAULT_BUSINESS_TIMEZONE,
): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid date input: "${String(input)}"`);
  }

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes): string => {
    const val = parts.find((p) => p.type === type)?.value;
    if (!val) throw new Error(`Missing date part "${type}"`);
    return val;
  };

  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')} ${hour}:${get('minute')}:${get('second')}`;
}

function getTimeZoneOffsetMs(utcDate: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(utcDate);
  const num = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);

  const hour = num('hour') === 24 ? 0 : num('hour');
  const asUtc = Date.UTC(
    num('year'),
    num('month') - 1,
    num('day'),
    hour,
    num('minute'),
    num('second'),
  );
  return asUtc - utcDate.getTime();
}

/**
 * Computes the exact UTC interval [start, endExclusive) corresponding to a business calendar day
 * in the specified IANA timezone (default: Asia/Dhaka, UTC+06:00).
 */
export function businessDateToUtcRange(
  businessDate: string,
  timeZone: string = DEFAULT_BUSINESS_TIMEZONE,
): { start: Date; endExclusive: Date } {
  if (!isValidBusinessDate(businessDate)) {
    throw new Error(`Invalid business date: "${businessDate}"`);
  }

  const [yStr, mStr, dStr] = businessDate.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);

  const resolveLocalMidnight = (y: number, m: number, d: number): Date => {
    const approxUtc = new Date(Date.UTC(y, m - 1, d, 0, 0, 0));
    const offset1 = getTimeZoneOffsetMs(approxUtc, timeZone);
    const candidate = new Date(approxUtc.getTime() - offset1);
    const offset2 = getTimeZoneOffsetMs(candidate, timeZone);
    return offset1 === offset2 ? candidate : new Date(approxUtc.getTime() - offset2);
  };

  const start = resolveLocalMidnight(year, month, day);
  const nextDayUtc = new Date(Date.UTC(year, month - 1, day + 1));
  const endExclusive = resolveLocalMidnight(
    nextDayUtc.getUTCFullYear(),
    nextDayUtc.getUTCMonth() + 1,
    nextDayUtc.getUTCDate(),
  );

  return { start, endExclusive };
}
