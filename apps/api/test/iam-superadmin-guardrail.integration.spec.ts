import { Controller, type INestApplication, Post } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { seedCompanyIam } from '../prisma/seed';
import { RequirePermission } from '../src/common/auth/auth.decorators';
import { type PrismaService } from '../src/common/database/prisma.service';
import { createTestApiApp, loginAndCompleteMfa } from './iam-test-utils';
import { type StartedTestPostgres, startMigratedPostgres } from './pg-test-harness';

const TEST_PW = 'BuildoraGuard@2026!';

@Controller('_finance_probe')
class FinanceProbeController {
  @Post('approve-payment')
  @RequirePermission('payments.vouchers.approve')
  approvePayment() {
    return { approved: true };
  }

  @Post('post-journal')
  @RequirePermission('accounting.journals.post')
  postJournal() {
    return { posted: true };
  }
}

describe('Super Administrator finance separation & dual-admin approval (integration)', () => {
  let pg: StartedTestPostgres;
  let app: INestApplication;
  let prisma: PrismaService;

  let superAdmin1Id: string;
  let superAdminRoleId: string;
  let financeManagerRoleId: string;
  let superAdmin1Cookie: string;
  let superAdmin2Cookie: string;

  beforeAll(async () => {
    pg = await startMigratedPostgres();
    const setup = await createTestApiApp(pg.connectionUri, {
      extraControllers: [FinanceProbeController],
    });
    app = setup.app;
    prisma = setup.prisma;

    const seeded = await seedCompanyIam(prisma, {
      defaultPassword: TEST_PW,
      fastHashForTests: true,
    });

    superAdmin1Id = seeded.usersByPrefix.get('superadmin')!.id;
    superAdminRoleId = seeded.rolesByCode.get('SUPER_ADMIN')!;
    financeManagerRoleId = seeded.rolesByCode.get('FINANCE_MANAGER')!;

    const sa1 = await loginAndCompleteMfa(app, 'superadmin@buildora.local', TEST_PW);
    superAdmin1Cookie = sa1.cookie;

    const sa2 = await loginAndCompleteMfa(app, 'superadmin2@buildora.local', TEST_PW);
    superAdmin2Cookie = sa2.cookie;
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('forbids Super Administrator from approving or posting any money document', async () => {
    const server = app.getHttpServer();

    const approveRes = await request(server)
      .post('/_finance_probe/approve-payment')
      .set('Cookie', superAdmin1Cookie)
      .expect(403);
    expect((approveRes.body as { code: string }).code).toBe('PERMISSION_DENIED');

    const postRes = await request(server)
      .post('/_finance_probe/post-journal')
      .set('Cookie', superAdmin1Cookie)
      .expect(403);
    expect((postRes.body as { code: string }).code).toBe('PERMISSION_DENIED');
  });

  it('forbids Super Administrator from adding finance permissions to SUPER_ADMIN or self-granting a finance role', async () => {
    const server = app.getHttpServer();

    // 1. Cannot add finance posting permissions to SUPER_ADMIN role matrix
    const editMatrixRes = await request(server)
      .put(`/iam/roles/${superAdminRoleId}/permissions`)
      .set('Cookie', superAdmin1Cookie)
      .send({
        permissionCodes: ['iam.users.manage', 'accounting.journals.post'],
      })
      .expect(403);
    expect((editMatrixRes.body as { code: string }).code).toBe('SUPER_ADMIN_FINANCE_FORBIDDEN');

    // 2. Cannot directly assign FINANCE_MANAGER to himself via PUT /iam/users/:id/roles
    const directAssignRes = await request(server)
      .put(`/iam/users/${superAdmin1Id}/roles`)
      .set('Cookie', superAdmin1Cookie)
      .send({ roleIds: [superAdminRoleId, financeManagerRoleId] })
      .expect(403);
    expect((directAssignRes.body as { code: string }).code).toBe('DUAL_ADMIN_APPROVAL_REQUIRED');

    // 3. Must submit a role_assignment_request
    const createReqRes = await request(server)
      .post('/iam/role-assignment-requests')
      .set('Cookie', superAdmin1Cookie)
      .send({
        targetUserId: superAdmin1Id,
        roleId: financeManagerRoleId,
        reason: 'Temporary finance coverage during holiday',
      })
      .expect(201);
    const requestId = (createReqRes.body as { id: string }).id;

    // 4. Cannot self-approve the request
    const selfApproveRes = await request(server)
      .post(`/iam/role-assignment-requests/${requestId}/approve`)
      .set('Cookie', superAdmin1Cookie)
      .send({ note: 'Trying to self-approve' })
      .expect(403);
    expect((selfApproveRes.body as { code: string }).code).toBe('SELF_APPROVAL_FORBIDDEN');

    // 5. DB CHECK constraint also blocks self-approval directly in SQL
    await expect(
      prisma.$executeRaw`
        UPDATE public.role_assignment_requests
        SET reviewed_by_id = ${superAdmin1Id}::uuid, status = 'APPROVED'
        WHERE id = ${requestId}::uuid
      `,
    ).rejects.toThrow(/chk_role_req_dual_control/i);

    // 6. Second administrator CAN approve the request, granting the role cleanly
    const secondAdminApproveRes = await request(server)
      .post(`/iam/role-assignment-requests/${requestId}/approve`)
      .set('Cookie', superAdmin2Cookie)
      .send({ note: 'Verified and approved by second admin' })
      .expect(200);
    expect((secondAdminApproveRes.body as { status: string }).status).toBe('APPROVED');

    // Now superAdmin1 has the approved finance role
    await request(server)
      .post('/_finance_probe/post-journal')
      .set('Cookie', superAdmin1Cookie)
      .expect(201);
  });
});
