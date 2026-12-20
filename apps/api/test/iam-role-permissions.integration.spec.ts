import { ROLE_CODES } from '@buildora/shared';
import { Controller, Get, type INestApplication, Post } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { seedCompanyIam } from '../prisma/seed';
import { RequirePermission } from '../src/common/auth/auth.decorators';
import { type PrismaService } from '../src/common/database/prisma.service';
import { createTestApiApp, loginAndCompleteMfa } from './iam-test-utils';
import { type StartedTestPostgres, startMigratedPostgres } from './pg-test-harness';

const TEST_PW = 'BuildoraRoles@2026!';

/**
 * Test-only controller exercising the real @RequirePermission() + SessionAuthGuard + PermissionGuard
 * pipeline across all Tier 1 modules for table-driven RBAC verification.
 */
@Controller('_rbac_probe')
class RbacProbeController {
  @Post('iam/users/manage')
  @RequirePermission('iam.users.manage')
  manageUsers() {
    return { ok: true };
  }

  @Get('iam/audit-logs/view')
  @RequirePermission('iam.audit_logs.view')
  viewAuditLogs() {
    return { ok: true };
  }

  @Post('accounting/journals/post')
  @RequirePermission('accounting.journals.post')
  postJournal() {
    return { ok: true };
  }

  @Post('payments/vouchers/approve')
  @RequirePermission('payments.vouchers.approve')
  approvePayment() {
    return { ok: true };
  }

  @Post('payments/vouchers/post')
  @RequirePermission('payments.vouchers.post')
  postPayment() {
    return { ok: true };
  }

  @Post('procurement/pos/create')
  @RequirePermission('procurement.purchase_orders.create')
  createPo() {
    return { ok: true };
  }

  @Post('procurement/pos/approve')
  @RequirePermission('procurement.purchase_orders.approve')
  approvePo() {
    return { ok: true };
  }

  @Post('inventory/stock/create')
  @RequirePermission('inventory.stock.create')
  createStock() {
    return { ok: true };
  }

  @Post('labour/sheets/create')
  @RequirePermission('labour.sheets.create')
  createLabourSheet() {
    return { ok: true };
  }

  @Post('labour/sheets/approve')
  @RequirePermission('labour.sheets.approve')
  approveLabourSheet() {
    return { ok: true };
  }

  @Post('workforce/employees/manage')
  @RequirePermission('workforce.employees.manage')
  manageEmployees() {
    return { ok: true };
  }

  @Post('boq/items/create')
  @RequirePermission('boq.items.create')
  createBoq() {
    return { ok: true };
  }

  @Post('site/logs/create')
  @RequirePermission('site.logs.create')
  createSiteLog() {
    return { ok: true };
  }

  @Get('reporting/financial/view')
  @RequirePermission('reporting.financial_reports.view')
  viewReports() {
    return { ok: true };
  }
}

interface RoleExpectation {
  roleCode: string;
  email: string;
  allowed: Array<{ method: 'get' | 'post'; path: string }>;
  forbidden: Array<{ method: 'get' | 'post'; path: string }>;
}

const ROLE_MATRIX_CASES: readonly RoleExpectation[] = [
  {
    roleCode: ROLE_CODES.SUPER_ADMIN,
    email: 'superadmin@buildora.local',
    allowed: [{ method: 'post', path: '/_rbac_probe/iam/users/manage' }],
    forbidden: [
      { method: 'get', path: '/_rbac_probe/iam/audit-logs/view' },
      { method: 'post', path: '/_rbac_probe/accounting/journals/post' },
      { method: 'post', path: '/_rbac_probe/payments/vouchers/approve' },
      { method: 'post', path: '/_rbac_probe/payments/vouchers/post' },
    ],
  },
  {
    roleCode: ROLE_CODES.OWNER_MD,
    email: 'owner@buildora.local',
    allowed: [
      { method: 'post', path: '/_rbac_probe/payments/vouchers/approve' },
      { method: 'post', path: '/_rbac_probe/procurement/pos/approve' },
      { method: 'get', path: '/_rbac_probe/reporting/financial/view' },
    ],
    forbidden: [
      { method: 'get', path: '/_rbac_probe/iam/audit-logs/view' },
      { method: 'post', path: '/_rbac_probe/accounting/journals/post' },
      { method: 'post', path: '/_rbac_probe/iam/users/manage' },
    ],
  },
  {
    roleCode: ROLE_CODES.OPERATIONS_MANAGER,
    email: 'ops@buildora.local',
    allowed: [
      { method: 'post', path: '/_rbac_probe/procurement/pos/approve' },
      { method: 'get', path: '/_rbac_probe/reporting/financial/view' },
    ],
    forbidden: [
      { method: 'post', path: '/_rbac_probe/accounting/journals/post' },
      { method: 'post', path: '/_rbac_probe/iam/users/manage' },
      { method: 'get', path: '/_rbac_probe/iam/audit-logs/view' },
    ],
  },
  {
    roleCode: ROLE_CODES.PROJECT_MANAGER,
    email: 'pm@buildora.local',
    allowed: [
      { method: 'post', path: '/_rbac_probe/labour/sheets/approve' },
      { method: 'get', path: '/_rbac_probe/reporting/financial/view' },
    ],
    forbidden: [
      { method: 'post', path: '/_rbac_probe/accounting/journals/post' },
      { method: 'post', path: '/_rbac_probe/payments/vouchers/post' },
      { method: 'get', path: '/_rbac_probe/iam/audit-logs/view' },
    ],
  },
  {
    roleCode: ROLE_CODES.QS,
    email: 'qs@buildora.local',
    allowed: [{ method: 'post', path: '/_rbac_probe/boq/items/create' }],
    forbidden: [
      { method: 'post', path: '/_rbac_probe/payments/vouchers/approve' },
      { method: 'post', path: '/_rbac_probe/accounting/journals/post' },
      { method: 'get', path: '/_rbac_probe/iam/audit-logs/view' },
    ],
  },
  {
    roleCode: ROLE_CODES.SITE_ENGINEER,
    email: 'site@buildora.local',
    allowed: [
      { method: 'post', path: '/_rbac_probe/site/logs/create' },
      { method: 'post', path: '/_rbac_probe/inventory/stock/create' },
    ],
    forbidden: [
      { method: 'post', path: '/_rbac_probe/labour/sheets/approve' },
      { method: 'post', path: '/_rbac_probe/accounting/journals/post' },
      { method: 'get', path: '/_rbac_probe/iam/audit-logs/view' },
    ],
  },
  {
    roleCode: ROLE_CODES.SUPERVISOR,
    email: 'supervisor@buildora.local',
    allowed: [
      { method: 'post', path: '/_rbac_probe/labour/sheets/create' },
      { method: 'post', path: '/_rbac_probe/site/logs/create' },
    ],
    forbidden: [
      { method: 'post', path: '/_rbac_probe/labour/sheets/approve' },
      { method: 'post', path: '/_rbac_probe/procurement/pos/create' },
      { method: 'get', path: '/_rbac_probe/iam/audit-logs/view' },
    ],
  },
  {
    roleCode: ROLE_CODES.PROCUREMENT_OFFICER,
    email: 'procurement@buildora.local',
    allowed: [{ method: 'post', path: '/_rbac_probe/procurement/pos/create' }],
    forbidden: [
      { method: 'post', path: '/_rbac_probe/procurement/pos/approve' },
      { method: 'post', path: '/_rbac_probe/payments/vouchers/post' },
      { method: 'get', path: '/_rbac_probe/iam/audit-logs/view' },
    ],
  },
  {
    roleCode: ROLE_CODES.STOREKEEPER,
    email: 'store@buildora.local',
    allowed: [{ method: 'post', path: '/_rbac_probe/inventory/stock/create' }],
    forbidden: [
      { method: 'post', path: '/_rbac_probe/procurement/pos/create' },
      { method: 'post', path: '/_rbac_probe/accounting/journals/post' },
      { method: 'get', path: '/_rbac_probe/iam/audit-logs/view' },
    ],
  },
  {
    roleCode: ROLE_CODES.HR_MANAGER,
    email: 'hr@buildora.local',
    allowed: [{ method: 'post', path: '/_rbac_probe/workforce/employees/manage' }],
    forbidden: [
      { method: 'post', path: '/_rbac_probe/payments/vouchers/post' },
      { method: 'post', path: '/_rbac_probe/accounting/journals/post' },
      { method: 'get', path: '/_rbac_probe/iam/audit-logs/view' },
    ],
  },
  {
    roleCode: ROLE_CODES.ACCOUNTANT,
    email: 'accountant@buildora.local',
    allowed: [
      { method: 'post', path: '/_rbac_probe/accounting/journals/post' },
      { method: 'post', path: '/_rbac_probe/payments/vouchers/post' },
      { method: 'get', path: '/_rbac_probe/reporting/financial/view' },
    ],
    forbidden: [
      { method: 'post', path: '/_rbac_probe/iam/users/manage' },
      { method: 'post', path: '/_rbac_probe/payments/vouchers/approve' },
      { method: 'get', path: '/_rbac_probe/iam/audit-logs/view' },
    ],
  },
  {
    roleCode: ROLE_CODES.FINANCE_MANAGER,
    email: 'finance@buildora.local',
    allowed: [
      { method: 'post', path: '/_rbac_probe/accounting/journals/post' },
      { method: 'post', path: '/_rbac_probe/payments/vouchers/approve' },
      { method: 'post', path: '/_rbac_probe/payments/vouchers/post' },
      { method: 'get', path: '/_rbac_probe/reporting/financial/view' },
    ],
    forbidden: [
      { method: 'post', path: '/_rbac_probe/iam/users/manage' },
      { method: 'get', path: '/_rbac_probe/iam/audit-logs/view' },
    ],
  },
  {
    roleCode: ROLE_CODES.INTERNAL_AUDITOR,
    email: 'auditor@buildora.local',
    allowed: [
      { method: 'get', path: '/_rbac_probe/iam/audit-logs/view' },
      { method: 'get', path: '/_rbac_probe/reporting/financial/view' },
    ],
    forbidden: [
      { method: 'post', path: '/_rbac_probe/iam/users/manage' },
      { method: 'post', path: '/_rbac_probe/accounting/journals/post' },
      { method: 'post', path: '/_rbac_probe/payments/vouchers/approve' },
      { method: 'post', path: '/_rbac_probe/procurement/pos/create' },
      { method: 'post', path: '/_rbac_probe/labour/sheets/create' },
      { method: 'post', path: '/_rbac_probe/site/logs/create' },
    ],
  },
];

describe('Table-driven RBAC permissions across all 13 seeded roles (integration)', () => {
  let pg: StartedTestPostgres;
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    pg = await startMigratedPostgres();
    const setup = await createTestApiApp(pg.connectionUri, {
      extraControllers: [RbacProbeController],
    });
    app = setup.app;
    prisma = setup.prisma;

    await seedCompanyIam(prisma, {
      defaultPassword: TEST_PW,
      fastHashForTests: true,
    });
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it.each(ROLE_MATRIX_CASES)(
    'enforces exact allowed & forbidden actions for $roleCode',
    async ({ email, allowed, forbidden }) => {
      const server = app.getHttpServer();
      const { cookie } = await loginAndCompleteMfa(app, email, TEST_PW);

      for (const action of allowed) {
        const res = await request(server)[action.method](action.path).set('Cookie', cookie);
        expect(res.status, `Expected ${email} to be ALLOWED on ${action.path}`).toBeLessThan(300);
      }

      for (const action of forbidden) {
        const res = await request(server)[action.method](action.path).set('Cookie', cookie);
        expect(res.status, `Expected ${email} to be FORBIDDEN on ${action.path}`).toBe(403);
      }
    },
  );
});
