import { healthResponseSchema } from '@buildora/shared';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '../src/app.module';
import { AppConfigService } from '../src/common/config/app-config.service';
import { type StartedTestPostgres, startMigratedPostgres } from './pg-test-harness';

describe('GET /healthz (integration)', () => {
  let pg: StartedTestPostgres;
  let app: INestApplication;

  beforeAll(async () => {
    pg = await startMigratedPostgres();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(AppConfigService)
      .useValue(
        new AppConfigService({
          ...process.env,
          NODE_ENV: 'test',
          DATABASE_URL: pg.connectionUri,
          APP_TIMEZONE: 'Asia/Dhaka',
          LOG_LEVEL: 'silent',
        }),
      )
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('returns 200 with connected database and applied initial migration', async () => {
    const res = await request(app.getHttpServer()).get('/healthz').expect(200);
    const parsed = healthResponseSchema.parse(res.body);

    expect(parsed.status).toBe('ok');
    expect(parsed.database.connected).toBe(true);
    expect(parsed.database.migrations.appliedCount).toBeGreaterThanOrEqual(2);
    expect(parsed.database.migrations.latestMigration).toBe('20261221010000_iam_and_audit_logs');
    expect(parsed.database.migrations.hasFailedMigrations).toBe(false);
  });
});
