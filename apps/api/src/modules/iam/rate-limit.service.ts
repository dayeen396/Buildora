import { ErrorType } from '@buildora/shared';
import { HttpStatus, Injectable } from '@nestjs/common';

import { AppConfigService } from '../../common/config/app-config.service';
import { DomainError } from '../../common/errors/domain.error';

@Injectable()
export class RateLimitService {
  private readonly buckets = new Map<string, number[]>();

  constructor(private readonly config: AppConfigService) {}

  consume(key: string, nowMs: number = Date.now()): void {
    const windowMs = this.config.authRateLimitWindowMs;
    const maxAttempts = this.config.authRateLimitMax;
    const cutoff = nowMs - windowMs;

    const existing = this.buckets.get(key) ?? [];
    const recent = existing.filter((ts) => ts > cutoff);

    if (recent.length >= maxAttempts) {
      this.buckets.set(key, recent);
      throw new DomainError({
        type: ErrorType.FORBIDDEN,
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please wait before trying again.',
        httpStatus: HttpStatus.TOO_MANY_REQUESTS,
      });
    }

    recent.push(nowMs);
    this.buckets.set(key, recent);
  }

  reset(): void {
    this.buckets.clear();
  }
}
