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
}
