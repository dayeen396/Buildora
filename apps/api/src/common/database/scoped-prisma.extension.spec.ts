import { describe, expect, it } from 'vitest';

import { buildScopeFilter } from './scoped-prisma.extension';

describe('scoped-prisma extension filter builder', () => {
  const restrictedScope = {
    userId: 'user-1',
    companyId: 'company-a',
    allBranches: false,
    branchIds: ['branch-1'],
    allProjects: false,
    projectIds: ['proj-1', 'proj-2'],
  };

  it('injects companyId filter on company-scoped models', () => {
    expect(buildScopeFilter('User', restrictedScope)).toEqual({ companyId: 'company-a' });
    expect(buildScopeFilter('Role', restrictedScope)).toEqual({ companyId: 'company-a' });
    expect(buildScopeFilter('AuditLog', restrictedScope)).toEqual({ companyId: 'company-a' });
  });

  it('injects both companyId and projectId filters on project-scoped models when restricted', () => {
    expect(buildScopeFilter('UserProjectAccess', restrictedScope)).toEqual({
      AND: [{ companyId: 'company-a' }, { projectId: { in: ['proj-1', 'proj-2'] } }],
    });
  });

  it('omits projectId filter when allProjects is true', () => {
    expect(
      buildScopeFilter('UserProjectAccess', { ...restrictedScope, allProjects: true }),
    ).toEqual({ companyId: 'company-a' });
  });

  it('returns null for global catalogue tables like Permission', () => {
    expect(buildScopeFilter('Permission', restrictedScope)).toBeNull();
  });
});
