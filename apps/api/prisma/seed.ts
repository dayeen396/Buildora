import { PERMISSION_CATALOGUE, ROLE_CODES, SEED_ROLES } from '@buildora/shared';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

export const DEFAULT_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
export const DEFAULT_BRANCH_IDS = [
  '22222222-2222-4222-8222-222222222201', // Dhaka HQ
  '22222222-2222-4222-8222-222222222202', // Chattogram Regional Branch
] as const;
export const DEFAULT_PROJECT_IDS = [
  '33333333-3333-4333-8333-333333333301', // Padma Commercial Tower
  '33333333-3333-4333-8333-333333333302', // Sylhet Highway Overpass
] as const;

export const SEED_USER_SPECS: ReadonlyArray<{
  emailPrefix: string;
  fullName: string;
  roleCode: (typeof ROLE_CODES)[keyof typeof ROLE_CODES];
}> = [
  { emailPrefix: 'superadmin', fullName: 'System Super Admin', roleCode: ROLE_CODES.SUPER_ADMIN },
  {
    emailPrefix: 'superadmin2',
    fullName: 'Secondary Super Admin',
    roleCode: ROLE_CODES.SUPER_ADMIN,
  },
  { emailPrefix: 'owner', fullName: 'Managing Director', roleCode: ROLE_CODES.OWNER_MD },
  { emailPrefix: 'ops', fullName: 'Operations Manager', roleCode: ROLE_CODES.OPERATIONS_MANAGER },
  { emailPrefix: 'pm', fullName: 'Project Manager', roleCode: ROLE_CODES.PROJECT_MANAGER },
  { emailPrefix: 'qs', fullName: 'Quantity Surveyor', roleCode: ROLE_CODES.QS },
  { emailPrefix: 'site', fullName: 'Site Engineer', roleCode: ROLE_CODES.SITE_ENGINEER },
  { emailPrefix: 'supervisor', fullName: 'Site Supervisor', roleCode: ROLE_CODES.SUPERVISOR },
  {
    emailPrefix: 'procurement',
    fullName: 'Procurement Officer',
    roleCode: ROLE_CODES.PROCUREMENT_OFFICER,
  },
  { emailPrefix: 'store', fullName: 'Storekeeper', roleCode: ROLE_CODES.STOREKEEPER },
  { emailPrefix: 'hr', fullName: 'HR Manager', roleCode: ROLE_CODES.HR_MANAGER },
  { emailPrefix: 'accountant', fullName: 'Senior Accountant', roleCode: ROLE_CODES.ACCOUNTANT },
  { emailPrefix: 'finance', fullName: 'Finance Manager', roleCode: ROLE_CODES.FINANCE_MANAGER },
  { emailPrefix: 'auditor', fullName: 'Internal Auditor', roleCode: ROLE_CODES.INTERNAL_AUDITOR },
];

export interface SeedCompanyOptions {
  companyId?: string;
  emailDomain?: string;
  defaultPassword?: string;
  branchIds?: readonly string[];
  projectIds?: readonly string[];
  fastHashForTests?: boolean;
}

export async function seedPermissionsCatalogue(prisma: PrismaClient): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const perm of PERMISSION_CATALOGUE) {
    const row = await prisma.permission.upsert({
      where: { code: perm.code },
      update: {
        module: perm.module,
        resource: perm.resource,
        action: perm.action,
        description: perm.description,
        isFinancePosting: perm.isFinancePosting,
      },
      create: {
        code: perm.code,
        module: perm.module,
        resource: perm.resource,
        action: perm.action,
        description: perm.description,
        isFinancePosting: perm.isFinancePosting,
      },
    });
    map.set(row.code, row.id);
  }
  return map;
}

export async function seedCompanyIam(
  prisma: PrismaClient,
  options: SeedCompanyOptions = {},
): Promise<{
  companyId: string;
  rolesByCode: Map<string, string>;
  usersByPrefix: Map<string, { id: string; email: string; roleCode: string }>;
}> {
  const companyId = options.companyId ?? DEFAULT_COMPANY_ID;
  const emailDomain = options.emailDomain ?? 'buildora.local';
  const defaultPassword = options.defaultPassword ?? 'Buildora@2026!';
  const branchIds = options.branchIds ?? DEFAULT_BRANCH_IDS;
  const projectIds = options.projectIds ?? DEFAULT_PROJECT_IDS;

  const permIdByCode = await seedPermissionsCatalogue(prisma);
  const rolesByCode = new Map<string, string>();

  for (const roleDef of SEED_ROLES) {
    const role = await prisma.role.upsert({
      where: {
        companyId_code: {
          companyId,
          code: roleDef.code,
        },
      },
      update: {
        name: roleDef.name,
        description: roleDef.description,
        mfaRequired: roleDef.mfaRequired,
        isSystem: true,
        isReadOnly: roleDef.isReadOnly,
      },
      create: {
        companyId,
        code: roleDef.code,
        name: roleDef.name,
        description: roleDef.description,
        mfaRequired: roleDef.mfaRequired,
        isSystem: true,
        isReadOnly: roleDef.isReadOnly,
      },
    });
    rolesByCode.set(roleDef.code, role.id);

    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    const permissionRows = roleDef.permissions
      .map((code) => permIdByCode.get(code))
      .filter((id): id is string => Boolean(id))
      .map((permissionId) => ({ roleId: role.id, permissionId }));

    if (permissionRows.length > 0) {
      await prisma.rolePermission.createMany({
        data: permissionRows,
        skipDuplicates: true,
      });
    }
  }

  const passwordHash = await argon2.hash(defaultPassword, {
    type: argon2.argon2id,
    memoryCost: options.fastHashForTests ? 4096 : 65536,
    timeCost: options.fastHashForTests ? 2 : 3,
    parallelism: 1,
  });

  const usersByPrefix = new Map<string, { id: string; email: string; roleCode: string }>();

  for (const spec of SEED_USER_SPECS) {
    const roleDef = SEED_ROLES.find((r) => r.code === spec.roleCode)!;
    const roleId = rolesByCode.get(spec.roleCode)!;
    const email = `${spec.emailPrefix}@${emailDomain}`.toLowerCase();

    const user = await prisma.user.upsert({
      where: { email },
      update: {
        fullName: spec.fullName,
        isActive: true,
        allBranchesAccess: roleDef.allBranchesAccess,
        allProjectsAccess: roleDef.allProjectsAccess,
      },
      create: {
        companyId,
        email,
        fullName: spec.fullName,
        passwordHash,
        isActive: true,
        allBranchesAccess: roleDef.allBranchesAccess,
        allProjectsAccess: roleDef.allProjectsAccess,
      },
    });

    await prisma.userRole.upsert({
      where: {
        userId_roleId: {
          userId: user.id,
          roleId,
        },
      },
      update: {},
      create: {
        userId: user.id,
        roleId,
      },
    });

    if (!roleDef.allBranchesAccess && branchIds[0]) {
      await prisma.userBranchAccess.upsert({
        where: {
          userId_branchId: {
            userId: user.id,
            branchId: branchIds[0],
          },
        },
        update: {},
        create: {
          companyId,
          userId: user.id,
          branchId: branchIds[0],
        },
      });
    }

    if (!roleDef.allProjectsAccess && projectIds[0]) {
      await prisma.userProjectAccess.upsert({
        where: {
          userId_projectId: {
            userId: user.id,
            projectId: projectIds[0],
          },
        },
        update: {},
        create: {
          companyId,
          userId: user.id,
          projectId: projectIds[0],
        },
      });
    }

    usersByPrefix.set(spec.emailPrefix, { id: user.id, email, roleCode: spec.roleCode });
  }

  return { companyId, rolesByCode, usersByPrefix };
}

async function main(): Promise<void> {
  const prisma = new PrismaClient();
  try {
    const defaultPassword = process.env.SEED_DEFAULT_PASSWORD || 'Buildora@2026!';
    const result = await seedCompanyIam(prisma, { defaultPassword });
    process.stdout.write(
      `Seeded ${PERMISSION_CATALOGUE.length} permissions, ${result.rolesByCode.size} roles, and ${result.usersByPrefix.size} users for company ${result.companyId}\n`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  });
}
