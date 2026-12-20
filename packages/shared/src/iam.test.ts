import { describe, expect, it } from 'vitest';

import {
  FINANCE_POSTING_PERMISSION_CODES,
  isFinancePostingPermission,
  PERMISSION_CATALOGUE,
  PERMISSION_CODE_SET,
  ROLE_CODES,
  SEED_ROLES,
  TIER1_MODULES,
} from './iam.js';

describe('IAM permission catalogue & seeded roles', () => {
  it('covers every Tier 1 module with module.resource.action naming', () => {
    const coveredModules = new Set(PERMISSION_CATALOGUE.map((p) => p.module));
    for (const mod of TIER1_MODULES) {
      expect(coveredModules.has(mod)).toBe(true);
    }

    for (const perm of PERMISSION_CATALOGUE) {
      expect(perm.code).toMatch(/^[a-z_]+\.[a-z_]+\.[a-z_]+$/);
    }
    expect(PERMISSION_CODE_SET.size).toBe(PERMISSION_CATALOGUE.length);
  });

  it('defines all seeded roles with valid permissions only', () => {
    expect(SEED_ROLES.length).toBe(13);
    for (const role of SEED_ROLES) {
      for (const perm of role.permissions) {
        expect(PERMISSION_CODE_SET.has(perm), `Unknown perm ${perm} on ${role.code}`).toBe(true);
      }
    }
  });

  it('enforces MFA requirement on Super Admin, Owner/MD, Finance Manager, Accountant, and Auditor', () => {
    const mfaRequiredCodes = SEED_ROLES.filter((r) => r.mfaRequired).map((r) => r.code);
    expect(mfaRequiredCodes.sort()).toEqual(
      [
        ROLE_CODES.SUPER_ADMIN,
        ROLE_CODES.OWNER_MD,
        ROLE_CODES.FINANCE_MANAGER,
        ROLE_CODES.ACCOUNTANT,
        ROLE_CODES.INTERNAL_AUDITOR,
      ].sort(),
    );
  });

  it('grants Super Administrator zero finance posting permissions', () => {
    const superAdmin = SEED_ROLES.find((r) => r.code === ROLE_CODES.SUPER_ADMIN);
    expect(superAdmin).toBeDefined();
    for (const perm of superAdmin!.permissions) {
      expect(isFinancePostingPermission(perm)).toBe(false);
    }
    expect(FINANCE_POSTING_PERMISSION_CODES.size).toBeGreaterThan(0);
  });

  it('keeps Internal Auditor strictly read-only and sole holder of iam.audit_logs.view', () => {
    const auditor = SEED_ROLES.find((r) => r.code === ROLE_CODES.INTERNAL_AUDITOR);
    expect(auditor).toBeDefined();
    expect(auditor!.isReadOnly).toBe(true);
    for (const perm of auditor!.permissions) {
      expect(perm.endsWith('.view')).toBe(true);
    }

    const rolesWithAuditView = SEED_ROLES.filter((r) =>
      r.permissions.includes('iam.audit_logs.view'),
    ).map((r) => r.code);
    expect(rolesWithAuditView).toEqual([ROLE_CODES.INTERNAL_AUDITOR]);
  });
});
