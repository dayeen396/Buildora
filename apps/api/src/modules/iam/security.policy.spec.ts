import { describe, expect, it } from 'vitest';

import { AppConfigService } from '../../common/config/app-config.service';
import { computeProgressiveLockoutMs } from './auth.service';
import { RateLimitService } from './rate-limit.service';

describe('IAM security policies (lockout & rate limit)', () => {
  it('computes progressive lockout windows cleanly', () => {
    expect(computeProgressiveLockoutMs(1)).toBe(0);
    expect(computeProgressiveLockoutMs(4)).toBe(0);
    expect(computeProgressiveLockoutMs(5)).toBe(60_000);
    expect(computeProgressiveLockoutMs(6)).toBe(5 * 60_000);
    expect(computeProgressiveLockoutMs(7)).toBe(15 * 60_000);
    expect(computeProgressiveLockoutMs(8)).toBe(60 * 60_000);
  });

  it('enforces sliding-window rate limit per key', () => {
    const config = new AppConfigService({
      NODE_ENV: 'test',
      AUTH_RATE_LIMIT_MAX: '3',
      AUTH_RATE_LIMIT_WINDOW_SECONDS: '60',
    });
    const limiter = new RateLimitService(config);
    const t0 = 1_000_000;

    limiter.consume('login:127.0.0.1:a@b.com', t0);
    limiter.consume('login:127.0.0.1:a@b.com', t0 + 1_000);
    limiter.consume('login:127.0.0.1:a@b.com', t0 + 2_000);
    expect(() => limiter.consume('login:127.0.0.1:a@b.com', t0 + 3_000)).toThrow(
      /Too many requests/,
    );

    // Succeeds again after window elapses
    expect(() => limiter.consume('login:127.0.0.1:a@b.com', t0 + 61_000)).not.toThrow();
  });
});
