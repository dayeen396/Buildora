import { Injectable } from '@nestjs/common';

import type { UserAccessScope } from '../../common/auth/auth-context.types';
import { PrismaService } from '../../common/database/prisma.service';
import { NotFoundDomainError } from '../../common/errors/domain.error';

export interface EffectiveAccessSummary {
  scope: UserAccessScope;
  roles: Array<{ id: string; code: string; name: string; mfaRequired: boolean }>;
  permissions: string[];
  mfaRequired: boolean;
}

@Injectable()
export class ScopeService {
  constructor(private readonly prisma: PrismaService) {}

  async getUserScope(userId: string): Promise<UserAccessScope> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        companyId: true,
        allBranchesAccess: true,
        allProjectsAccess: true,
        branchAccess: { select: { branchId: true } },
        projectAccess: { select: { projectId: true } },
      },
    });

    if (!user) {
      throw new NotFoundDomainError('USER_NOT_FOUND', 'User not found');
    }

    return {
      userId: user.id,
      companyId: user.companyId,
      allBranches: user.allBranchesAccess,
      branchIds: user.branchAccess.map((b) => b.branchId),
      allProjects: user.allProjectsAccess,
      projectIds: user.projectAccess.map((p) => p.projectId),
    };
  }

  async getEffectiveAccess(userId: string): Promise<EffectiveAccessSummary> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        companyId: true,
        allBranchesAccess: true,
        allProjectsAccess: true,
        branchAccess: { select: { branchId: true } },
        projectAccess: { select: { projectId: true } },
        userRoles: {
          select: {
            role: {
              select: {
                id: true,
                code: true,
                name: true,
                mfaRequired: true,
                rolePermissions: {
                  select: {
                    permission: {
                      select: {
                        code: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (!user) {
      throw new NotFoundDomainError('USER_NOT_FOUND', 'User not found');
    }

    const roles = user.userRoles.map((ur) => ({
      id: ur.role.id,
      code: ur.role.code,
      name: ur.role.name,
      mfaRequired: ur.role.mfaRequired,
    }));

    const permSet = new Set<string>();
    for (const ur of user.userRoles) {
      for (const rp of ur.role.rolePermissions) {
        permSet.add(rp.permission.code);
      }
    }

    const mfaRequired = roles.some((r) => r.mfaRequired);

    return {
      scope: {
        userId: user.id,
        companyId: user.companyId,
        allBranches: user.allBranchesAccess,
        branchIds: user.branchAccess.map((b) => b.branchId),
        allProjects: user.allProjectsAccess,
        projectIds: user.projectAccess.map((p) => p.projectId),
      },
      roles,
      permissions: Array.from(permSet).sort(),
      mfaRequired,
    };
  }
}
