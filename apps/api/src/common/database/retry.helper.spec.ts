import { describe, expect, it, vi } from 'vitest';

import { isRetryableDbError, withDbRetry } from './retry.helper';

describe('withDbRetry', () => {
  it('identifies PostgreSQL deadlock (40P01), serialization (40001), and Prisma P2034 errors', () => {
    expect(isRetryableDbError({ code: '40P01' })).toBe(true);
    expect(isRetryableDbError({ code: '40001' })).toBe(true);
    expect(isRetryableDbError({ code: 'P2034' })).toBe(true);
    expect(isRetryableDbError({ meta: { code: '40P01' } })).toBe(true);
    expect(isRetryableDbError({ cause: { code: '40001' } })).toBe(true);
    expect(isRetryableDbError({ code: '23505' })).toBe(false);
  });

  it('retries up to 3 attempts on deadlock and succeeds when a later attempt works', async () => {
    const fn = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce({ code: '40P01' })
      .mockRejectedValueOnce({ code: '40001' })
      .mockResolvedValueOnce('posted');

    const result = await withDbRetry(fn, { maxAttempts: 3, baseDelayMs: 1 });
    expect(result).toBe('posted');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('stops after max 3 attempts and rethrows the retryable error', async () => {
    const err = Object.assign(new Error('deadlock detected'), { code: '40P01' });
    const fn = vi.fn<() => Promise<never>>().mockRejectedValue(err);

    await expect(withDbRetry(fn, { maxAttempts: 3, baseDelayMs: 1 })).rejects.toThrow(
      'deadlock detected',
    );
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('does not retry non-retryable database errors', async () => {
    const err = Object.assign(new Error('unique violation'), { code: '23505' });
    const fn = vi.fn<() => Promise<never>>().mockRejectedValue(err);

    await expect(withDbRetry(fn, { maxAttempts: 3, baseDelayMs: 1 })).rejects.toThrow(
      'unique violation',
    );
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
