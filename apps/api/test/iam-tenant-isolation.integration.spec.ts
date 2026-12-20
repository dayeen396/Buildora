import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { seedCompanyIam } from '../prisma/seed';
import { type PrismaService } from '../src/common/database/prisma.service';
import { createTestApiApp, loginAndCompleteMfa } from './iam-test-utils';
import { type StartedTestPostgres, startMigratedPostgres } from './pg-test-harness';

const COMPANY_A_ID = '11111111-1111-4111-8111-111111111111';
const COMPANY_B_ID = '99999999-9999-4999-8999-999999999999';
const TEST_PW = 'BuildoraTest@2026!';

describe('Multi-company tenant isolation (integration)', () => {
  let pg: StartedTestPostgres;
  let app: INestApplication;
  let prisma: PrismaService;

  let companyBAdminId: string;
  let companyBRoleId: string;
  let companyBRequestId: string;
  let companyBSessionId: string;
  let companyBAuditMarker: string;

  let companyAAdminCookie: string;
  let companyAAuditorCookie: string;

  beforeAll(async () => {
    pg = await startMigratedPostgres();
    const setup = await createTestApiApp(pg.connectionUri);
    app = setup.app;
    prisma = setup.prisma;

    await seedCompanyIam(prisma, {
      companyId: COMPANY_A_ID,
      emailDomain: 'companya.local',
      defaultPassword: TEST_PW,
      fastHashForTests: true,
    });

    const companyB = await seedCompanyIam(prisma, {
      companyId: COMPANY_B_ID,
      emailDomain: 'companyb.local',
      defaultPassword: TEST_PW,
      fastHashForTests: true,
    });

    companyBAdminId = companyB.usersByPrefix.get('superadmin')!.id;
    companyBRoleId = companyB.rolesByCode.get('PROJECT_MANAGER')!;

    // Authenticate Company B admin to create Company B session, role request, and audit logs
    const compBLogin = await loginAndCompleteMfa(app, 'superadmin@companyb.local', TEST_PW);
    const compBSessions = await request(app.getHttpServer())
      .get('/iam/auth/sessions')
      .set('Cookie', compBLogin.cookie)
      .expect(200);
    companyBSessionId = (compBSessions.body as Array<{ id: string }>)[0]!.id;

    companyBAuditMarker = 'COMPANY_B_CONFIDENTIAL_REASON_XYZ';
    const compBReq = await request(app.getHttpServer())
      .post('/iam/role-assignment-requests')
      .set('Cookie', compBLogin.cookie)
      .send({
        targetUserId: companyB.usersByPrefix.get('pm')!.id,
        roleId: companyB.rolesByCode.get('ACCOUNTANT')!,
        reason: companyBAuditMarker,
      })
      .expect(201);
    companyBRequestId = (compBReq.body as { id: string }).id;

    // Authenticate Company A Super Admin & Company A Internal Auditor
    const compAAdmin = await loginAndCompleteMfa(app, 'superadmin@companya.local', TEST_PW);
    companyAAdminCookie = compAAdmin.cookie;

    const compAAuditor = await loginAndCompleteMfa(app, 'auditor@companya.local', TEST_PW);
    companyAAuditorCookie = compAAuditor.cookie;
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('prevents Company A from listing, reading, or updating Company B users', async () => {
    const server = app.getHttpServer();

    const listRes = await request(server)
      .get('/iam/users')
      .set('Cookie', companyAAdminCookie)
      .expect(200);
    const users = listRes.body as Array<{ id: string; companyId: string; email: string }>;
    expect(users.length).toBeGreaterThan(0);
    expect(users.every((u) => u.companyId === COMPANY_A_ID)).toBe(true);
    expect(users.some((u) => u.id === companyBAdminId)).toBe(false);

    await request(server)
      .get(`/iam/users/${companyBAdminId}`)
      .set('Cookie', companyAAdminCookie)
      .expect(404);

    await request(server)
      .patch(`/iam/users/${companyBAdminId}`)
      .set('Cookie', companyAAdminCookie)
      .send({ fullName: 'Cross Tenant Tamper' })
      .expect(404);

    await request(server)
      .put(`/iam/users/${companyBAdminId}/roles`)
      .set('Cookie', companyAAdminCookie)
      .send({ roleIds: [] })
      .expect(404);
  });

  it('prevents Company A from listing or modifying Company B roles', async () => {
    const server = app.getHttpServer();

    const listRes = await request(server)
      .get('/iam/roles')
      .set('Cookie', companyAAdminCookie)
      .expect(200);
    const roles = listRes.body as Array<{ id: string; companyId: string }>;
    expect(roles.length).toBe(13);
    expect(roles.every((r) => r.companyId === COMPANY_A_ID)).toBe(true);
    expect(roles.some((r) => r.id === companyBRoleId)).toBe(false);

    await request(server)
      .put(`/iam/roles/${companyBRoleId}/permissions`)
      .set('Cookie', companyAAdminCookie)
      .send({ permissionCodes: ['projects.projects.view'] })
      .expect(404);
  });

  it('prevents Company A from reading or updating Company B project & branch access', async () => {
    const server = app.getHttpServer();

    await request(server)
      .get(`/iam/users/${companyBAdminId}/access`)
      .set('Cookie', companyAAdminCookie)
      .expect(404);

    await request(server)
      .put(`/iam/users/${companyBAdminId}/access`)
      .set('Cookie', companyAAdminCookie)
      .send({
        allBranchesAccess: false,
        allProjectsAccess: false,
        branchIds: [],
        projectIds: [],
      })
      .expect(404);
  });

  it('prevents Company A from listing, creating, approving, or rejecting Company B role assignment requests', async () => {
    const server = app.getHttpServer();

    const listRes = await request(server)
      .get('/iam/role-assignment-requests')
      .set('Cookie', companyAAdminCookie)
      .expect(200);
    const reqs = listRes.body as Array<{ id: string; companyId: string }>;
    expect(reqs.every((r) => r.companyId === COMPANY_A_ID)).toBe(true);
    expect(reqs.some((r) => r.id === companyBRequestId)).toBe(false);

    await request(server)
      .post('/iam/role-assignment-requests')
      .set('Cookie', companyAAdminCookie)
      .send({
        targetUserId: companyBAdminId,
        roleId: companyBRoleId,
        reason: 'Cross company injection attempt',
      })
      .expect(404);

    await request(server)
      .post(`/iam/role-assignment-requests/${companyBRequestId}/approve`)
      .set('Cookie', companyAAdminCookie)
      .send({})
      .expect(404);

    await request(server)
      .post(`/iam/role-assignment-requests/${companyBRequestId}/reject`)
      .set('Cookie', companyAAdminCookie)
      .send({})
      .expect(404);
  });

  it('prevents Company A Internal Auditor from seeing Company B audit logs and prevents cross-company session revocation', async () => {
    const server = app.getHttpServer();

    const auditRes = await request(server)
      .get('/iam/audit-logs')
      .query({ search: companyBAuditMarker })
      .set('Cookie', companyAAuditorCookie)
      .expect(200);

    const payload = auditRes.body as {
      items: Array<{ companyId: string | null; reason: string | null }>;
      total: number;
    };
    expect(payload.total).toBe(0);
    expect(payload.items).toHaveLength(0);

    const allLogsRes = await request(server)
      .get('/iam/audit-logs')
      .set('Cookie', companyAAuditorCookie)
      .expect(200);
    const allLogs = allLogsRes.body as { items: Array<{ companyId: string | null }> };
    expect(allLogs.items.length).toBeGreaterThan(0);
    expect(allLogs.items.every((l) => l.companyId === COMPANY_A_ID)).toBe(true);

    await request(server)
      .delete(`/iam/auth/sessions/${companyBSessionId}`)
      .set('Cookie', companyAAdminCookie)
      .expect(404);
  });
});
