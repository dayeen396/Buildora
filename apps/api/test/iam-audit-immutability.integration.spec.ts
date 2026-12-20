import type { INestApplication } from '@nestjs/common';
import { Client } from 'pg';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { seedCompanyIam } from '../prisma/seed';
import { type PrismaService } from '../src/common/database/prisma.service';
import { createTestApiApp, extractCookieHeader } from './iam-test-utils';
import { type StartedTestPostgres, startMigratedPostgres } from './pg-test-harness';

const TEST_PW = 'BuildoraAudit@2026!';

describe('Append-only audit_logs immutability & logging (integration)', () => {
  let pg: StartedTestPostgres;
  let app: INestApplication;
  let prisma: PrismaService;
  let adminClient: Client;
  let erpAppClient: Client;

  beforeAll(async () => {
    pg = await startMigratedPostgres();
    const setup = await createTestApiApp(pg.connectionUri);
    app = setup.app;
    prisma = setup.prisma;

    await seedCompanyIam(prisma, {
      defaultPassword: TEST_PW,
      fastHashForTests: true,
    });

    adminClient = new Client({ connectionString: pg.connectionUri });
    await adminClient.connect();
    await adminClient.query(`ALTER ROLE erp_app WITH PASSWORD 'erp_app_audit_test_pw'`);

    erpAppClient = new Client({
      host: pg.container.getHost(),
      port: pg.container.getPort(),
      database: pg.container.getDatabase(),
      user: 'erp_app',
      password: 'erp_app_audit_test_pw',
    });
    await erpAppClient.connect();
  });

  afterAll(async () => {
    await erpAppClient?.end();
    await adminClient?.end();
    await app?.close();
    await pg?.stop();
  });

  it('forbids UPDATE, DELETE, and TRUNCATE on audit_logs even through raw SQL as erp_app (and via trigger for superuser)', async () => {
    // erp_app CAN insert and select audit_logs
    const inserted = await erpAppClient.query<{ id: string }>(
      `INSERT INTO public.audit_logs (request_id, action, entity_type, reason)
       VALUES ('req-immutability-test', 'TEST_EVENT', 'system', 'initial')
       RETURNING id`,
    );
    const id = inserted.rows[0]?.id;
    expect(id).toBeTruthy();

    // erp_app CANNOT UPDATE or DELETE or TRUNCATE audit_logs
    await expect(
      erpAppClient.query(`UPDATE public.audit_logs SET reason = 'tampered' WHERE id = $1`, [id]),
    ).rejects.toThrow(/permission denied|APPEND_ONLY/i);

    await expect(
      erpAppClient.query(`DELETE FROM public.audit_logs WHERE id = $1`, [id]),
    ).rejects.toThrow(/permission denied|APPEND_ONLY/i);

    await expect(erpAppClient.query(`TRUNCATE TABLE public.audit_logs`)).rejects.toThrow(
      /permission denied/i,
    );

    // Even superuser/owner is blocked by the database trigger raising APPEND_ONLY
    await expect(
      adminClient.query(`UPDATE public.audit_logs SET reason = 'admin-tamper' WHERE id = $1`, [id]),
    ).rejects.toThrow(/APPEND_ONLY/);

    await expect(
      adminClient.query(`DELETE FROM public.audit_logs WHERE id = $1`, [id]),
    ).rejects.toThrow(/APPEND_ONLY/);
  });

  it('automatically records failed login, successful login, and logout events in audit_logs', async () => {
    const server = app.getHttpServer();

    await request(server)
      .post('/iam/auth/login')
      .send({ email: 'qs@buildora.local', password: 'WrongPassword!' })
      .expect(401);

    const loginRes = await request(server)
      .post('/iam/auth/login')
      .send({ email: 'qs@buildora.local', password: TEST_PW })
      .expect(200);
    const cookie = extractCookieHeader(loginRes.headers['set-cookie']);

    await request(server).post('/iam/auth/logout').set('Cookie', cookie).expect(200);

    const logs = await prisma.auditLog.findMany({
      where: {
        action: { in: ['AUTH_LOGIN_FAILED', 'AUTH_LOGIN_SUCCESS', 'AUTH_LOGOUT'] },
      },
      orderBy: { at: 'asc' },
    });

    const actions = new Set(logs.map((l) => l.action));
    expect(actions.has('AUTH_LOGIN_FAILED')).toBe(true);
    expect(actions.has('AUTH_LOGIN_SUCCESS')).toBe(true);
    expect(actions.has('AUTH_LOGOUT')).toBe(true);
  });
});
