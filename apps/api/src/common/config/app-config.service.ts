import { Injectable } from '@nestjs/common';

import { type AppEnv, parseEnv } from './env.schema';

@Injectable()
export class AppConfigService {
  private readonly env: AppEnv;

  constructor(rawEnv: NodeJS.ProcessEnv = process.env) {
    this.env = parseEnv(rawEnv);
  }

  get nodeEnv(): AppEnv['NODE_ENV'] {
    return this.env.NODE_ENV;
  }

  get isProduction(): boolean {
    return this.env.NODE_ENV === 'production';
  }

  get port(): number {
    return this.env.PORT;
  }

  get appTimezone(): string {
    return this.env.APP_TIMEZONE;
  }

  get logLevel(): AppEnv['LOG_LEVEL'] {
    return this.env.LOG_LEVEL;
  }

  get databaseUrl(): string {
    return this.env.DATABASE_URL;
  }

  get corsOrigin(): string {
    return this.env.CORS_ORIGIN;
  }

  get allowedOrigins(): string[] {
    return this.env.CORS_ORIGIN.split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0);
  }

  get sessionIdleTimeoutMs(): number {
    return Math.round(this.env.SESSION_IDLE_TIMEOUT_MINUTES * 60 * 1000);
  }

  get sessionAbsoluteTimeoutMs(): number {
    return Math.round(this.env.SESSION_ABSOLUTE_TIMEOUT_HOURS * 60 * 60 * 1000);
  }

  get mfaEncryptionKey(): string {
    return this.env.MFA_ENCRYPTION_KEY;
  }

  get cookieSecure(): boolean {
    return this.env.COOKIE_SECURE;
  }

  get authRateLimitMax(): number {
    return this.env.AUTH_RATE_LIMIT_MAX;
  }

  get authRateLimitWindowMs(): number {
    return this.env.AUTH_RATE_LIMIT_WINDOW_SECONDS * 1000;
  }
}
