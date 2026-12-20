import { ROLE_CODES, SEED_ROLES } from '@buildora/shared';
import { describe, expect, it } from 'vitest';

import { APP_NAV_ITEMS } from './AppShell';

function getVisibleNavLabelsForRole(roleCode: string): string[] {
  const role = SEED_ROLES.find((r) => r.code === roleCode)!;
  const permSet = new Set(role.permissions);
  return APP_NAV_ITEMS.filter(
    (item) => !item.requiredPermission || permSet.has(item.requiredPermission),
  ).map((item) => item.label);
}

describe('Permission-aware navigation', () => {
  it('shows Audit Logs ONLY to Internal Auditor and hides IAM management from non-admins', () => {
    const auditorNav = getVisibleNavLabelsForRole(ROLE_CODES.INTERNAL_AUDITOR);
    expect(auditorNav).toContain('Audit Logs');

    const superAdminNav = getVisibleNavLabelsForRole(ROLE_CODES.SUPER_ADMIN);
    expect(superAdminNav).toContain('Users & Approvals');
    expect(superAdminNav).toContain('Roles & Matrix');
    expect(superAdminNav).toContain('Project & Branch Access');
    expect(superAdminNav).not.toContain('Audit Logs');

    const supervisorNav = getVisibleNavLabelsForRole(ROLE_CODES.SUPERVISOR);
    expect(supervisorNav).toEqual(['Overview', 'Sessions & MFA']);
  });
});
