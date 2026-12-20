import {
  type AuditLogQuery,
  type CreateRoleAssignmentRequest,
  type CreateUserRequest,
  isFinancePostingPermission,
  type ReviewRoleAssignmentRequest,
  ROLE_CODES,
  type UpdateRolePermissionsRequest,
  type UpdateUserAccessRequest,
  type UpdateUserRequest,
  type UpdateUserRolesRequest,
} from '@buildora/shared';
import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import * as argon2 from 'argon2';

import { AuditService } from '../../common/audit/audit.service';
import type { AuthenticatedContext } from '../../common/auth/auth-context.types';
import { lockRowForUpdate } from '../../common/database/lock.helpers';
import { PrismaService } from '../../common/database/prisma.service';
import {
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from '../../common/errors/domain.error';
import type { RequestMeta } from './auth.service';

@Injectable()
export class IamAdminService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listUsers(auth: AuthenticatedContext) {
    const scoped = this.prisma.forScope(auth.scope);
    const users = await scoped.user.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        companyId: true,
        email: true,
        fullName: true,
        employeePartyId: true,
        isActive: true,
        allBranchesAccess: true,
        allProjectsAccess: true,
        mfaEnabled: true,
        lastLoginAt: true,
        createdAt: true,
        userRoles: {
          select: {
            role: {
              select: {
                id: true,
                code: true,
                name: true,
                mfaRequired: true,
              },
            },
          },
        },
        branchAccess: { select: { branchId: true } },
        projectAccess: { select: { projectId: true } },
      },
    });

    return users.map((u) => ({
      id: u.id,
      companyId: u.companyId,
      email: u.email,
      fullName: u.fullName,
      employeePartyId: u.employeePartyId,
      isActive: u.isActive,
      allBranchesAccess: u.allBranchesAccess,
      allProjectsAccess: u.allProjectsAccess,
      mfaEnabled: u.mfaEnabled,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
      roles: u.userRoles.map((ur) => ur.role),
      branchIds: u.branchAccess.map((b) => b.branchId),
      projectIds: u.projectAccess.map((p) => p.projectId),
    }));
  }

  async getUser(auth: AuthenticatedContext, targetUserId: string) {
    const scoped = this.prisma.forScope(auth.scope);
    const u = await scoped.user.findFirst({
      where: { id: targetUserId },
      select: {
        id: true,
        companyId: true,
        email: true,
        fullName: true,
        employeePartyId: true,
        isActive: true,
        allBranchesAccess: true,
        allProjectsAccess: true,
        mfaEnabled: true,
        lastLoginAt: true,
        createdAt: true,
        userRoles: {
          select: {
            role: {
              select: {
                id: true,
                code: true,
                name: true,
                mfaRequired: true,
              },
            },
          },
        },
        branchAccess: { select: { branchId: true } },
        projectAccess: { select: { projectId: true } },
      },
    });

    if (!u) {
      throw new NotFoundDomainError('USER_NOT_FOUND', 'User not found');
    }

    return {
      id: u.id,
      companyId: u.companyId,
      email: u.email,
      fullName: u.fullName,
      employeePartyId: u.employeePartyId,
      isActive: u.isActive,
      allBranchesAccess: u.allBranchesAccess,
      allProjectsAccess: u.allProjectsAccess,
      mfaEnabled: u.mfaEnabled,
      lastLoginAt: u.lastLoginAt,
      createdAt: u.createdAt,
      roles: u.userRoles.map((ur) => ur.role),
      branchIds: u.branchAccess.map((b) => b.branchId),
      projectIds: u.projectAccess.map((p) => p.projectId),
    };
  }

  async createUser(auth: AuthenticatedContext, input: CreateUserRequest, meta: RequestMeta) {
    const email = input.email.trim().toLowerCase();

    const existing = await this.prisma.user.findUnique({ where: { email } });
    if (existing) {
      throw new ConflictDomainError(
        'EMAIL_ALREADY_EXISTS',
        'A user with this email already exists',
      );
    }

    const roleIds = Array.from(new Set(input.roleIds ?? []));
    if (roleIds.length > 0) {
      const scopedRoles = await this.prisma.forScope(auth.scope).role.findMany({
        where: { id: { in: roleIds } },
        include: {
          rolePermissions: {
            include: { permission: true },
          },
        },
      });

      if (scopedRoles.length !== roleIds.length) {
        throw new ValidationDomainError('INVALID_ROLE_IDS', 'One or more roles were not found');
      }

      const financeRole = scopedRoles.find((r) =>
        r.rolePermissions.some((rp) => rp.permission.isFinancePosting),
      );
      if (financeRole) {
        throw new ForbiddenDomainError(
          'DUAL_ADMIN_APPROVAL_REQUIRED',
          `Assigning role "${financeRole.name}" (contains finance posting permissions) requires second-admin approval via role assignment requests.`,
          { roleId: financeRole.id, roleCode: financeRole.code },
        );
      }
    }

    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
      memoryCost: process.env.NODE_ENV === 'test' ? 4096 : 65536,
      timeCost: process.env.NODE_ENV === 'test' ? 2 : 3,
      parallelism: 1,
    });

    const created = await this.prisma.runInTransaction(async (tx) => {
      const scopedTx = this.prisma.forScope(auth.scope, tx);
      const user = await scopedTx.user.create({
        data: {
          companyId: auth.companyId,
          email,
          fullName: input.fullName,
          passwordHash,
          employeePartyId: input.employeePartyId ?? null,
          allBranchesAccess: input.allBranchesAccess ?? false,
          allProjectsAccess: input.allProjectsAccess ?? false,
        },
      });

      if (roleIds.length > 0) {
        await tx.userRole.createMany({
          data: roleIds.map((roleId) => ({
            userId: user.id,
            roleId,
            assignedBy: auth.userId,
          })),
        });
      }

      await this.auditService.record(
        {
          actorId: auth.userId,
          requestId: meta.requestId,
          ip: meta.ip,
          action: 'USER_CREATED',
          entityType: 'user',
          entityId: user.id,
          companyId: auth.companyId,
          after: {
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            roleIds,
          },
        },
        tx,
      );

      return user;
    });

    return this.getUser(auth, created.id);
  }

  async updateUser(
    auth: AuthenticatedContext,
    targetUserId: string,
    input: UpdateUserRequest,
    meta: RequestMeta,
  ) {
    const existing = await this.prisma.forScope(auth.scope).user.findFirst({
      where: { id: targetUserId },
    });

    if (!existing) {
      throw new NotFoundDomainError('USER_NOT_FOUND', 'User not found');
    }

    const passwordHash = input.password
      ? await argon2.hash(input.password, {
          type: argon2.argon2id,
          memoryCost: process.env.NODE_ENV === 'test' ? 4096 : 65536,
          timeCost: process.env.NODE_ENV === 'test' ? 2 : 3,
          parallelism: 1,
        })
      : undefined;

    await this.prisma.runInTransaction(async (tx) => {
      await lockRowForUpdate(tx, 'users', existing.id);
      const scopedTx = this.prisma.forScope(auth.scope, tx);
      const updated = await scopedTx.user.update({
        where: { id: existing.id },
        data: {
          fullName: input.fullName ?? existing.fullName,
          isActive: input.isActive ?? existing.isActive,
          employeePartyId:
            input.employeePartyId !== undefined ? input.employeePartyId : existing.employeePartyId,
          allBranchesAccess: input.allBranchesAccess ?? existing.allBranchesAccess,
          allProjectsAccess: input.allProjectsAccess ?? existing.allProjectsAccess,
          ...(passwordHash ? { passwordHash } : {}),
        },
      });

      if (input.isActive === false) {
        await tx.session.updateMany({
          where: { userId: existing.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await this.auditService.record(
        {
          actorId: auth.userId,
          requestId: meta.requestId,
          ip: meta.ip,
          action: 'USER_UPDATED',
          entityType: 'user',
          entityId: existing.id,
          companyId: auth.companyId,
          before: {
            fullName: existing.fullName,
            isActive: existing.isActive,
            employeePartyId: existing.employeePartyId,
            allBranchesAccess: existing.allBranchesAccess,
            allProjectsAccess: existing.allProjectsAccess,
          },
          after: {
            fullName: updated.fullName,
            isActive: updated.isActive,
            employeePartyId: updated.employeePartyId,
            allBranchesAccess: updated.allBranchesAccess,
            allProjectsAccess: updated.allProjectsAccess,
          },
        },
        tx,
      );
    });

    return this.getUser(auth, existing.id);
  }

  async listPermissions() {
    return this.prisma.permission.findMany({
      orderBy: [{ module: 'asc' }, { resource: 'asc' }, { action: 'asc' }],
    });
  }

  async listRoles(auth: AuthenticatedContext) {
    const scoped = this.prisma.forScope(auth.scope);
    const roles = await scoped.role.findMany({
      orderBy: { name: 'asc' },
      include: {
        rolePermissions: {
          include: {
            permission: {
              select: {
                id: true,
                code: true,
                module: true,
                resource: true,
                action: true,
                isFinancePosting: true,
              },
            },
          },
        },
        _count: {
          select: { userRoles: true },
        },
      },
    });

    return roles.map((role) => ({
      id: role.id,
      companyId: role.companyId,
      code: role.code,
      name: role.name,
      description: role.description,
      mfaRequired: role.mfaRequired,
      isSystem: role.isSystem,
      isReadOnly: role.isReadOnly,
      userCount: role._count.userRoles,
      hasFinancePostingPermissions: role.rolePermissions.some(
        (rp) => rp.permission.isFinancePosting,
      ),
      permissionCodes: role.rolePermissions.map((rp) => rp.permission.code).sort(),
    }));
  }

  async updateRolePermissions(
    auth: AuthenticatedContext,
    roleId: string,
    input: UpdateRolePermissionsRequest,
    meta: RequestMeta,
  ) {
    const scoped = this.prisma.forScope(auth.scope);
    const role = await scoped.role.findFirst({
      where: { id: roleId },
      include: {
        rolePermissions: {
          include: { permission: true },
        },
      },
    });

    if (!role) {
      throw new NotFoundDomainError('ROLE_NOT_FOUND', 'Role not found');
    }

    const requestedCodes = Array.from(new Set(input.permissionCodes));
    const permissions = await this.prisma.permission.findMany({
      where: { code: { in: requestedCodes } },
    });

    if (permissions.length !== requestedCodes.length) {
      const found = new Set(permissions.map((p) => p.code));
      const unknown = requestedCodes.filter((c) => !found.has(c));
      throw new ValidationDomainError('UNKNOWN_PERMISSIONS', 'Unknown permission codes provided', {
        unknown,
      });
    }

    // Rule: Internal Auditor is strictly read-only everywhere
    if (role.isReadOnly || role.code === ROLE_CODES.INTERNAL_AUDITOR) {
      const mutating = permissions.filter((p) => p.action !== 'view');
      if (mutating.length > 0) {
        throw new ForbiddenDomainError(
          'AUDITOR_READ_ONLY',
          'Internal Auditor role is strictly read-only and cannot hold mutating permissions',
          { forbiddenPermissions: mutating.map((p) => p.code) },
        );
      }
    }

    // Rule: Audit log search is auditor-only
    if (role.code !== ROLE_CODES.INTERNAL_AUDITOR) {
      const auditPerms = permissions.filter((p) => p.code === 'iam.audit_logs.view');
      if (auditPerms.length > 0) {
        throw new ForbiddenDomainError(
          'AUDIT_LOG_AUDITOR_ONLY',
          'Audit log search permission (iam.audit_logs.view) is restricted to Internal Auditor',
        );
      }
    }

    // Rule: Super Administrator holds NO approve/post/reverse permission on money documents
    if (role.code === ROLE_CODES.SUPER_ADMIN) {
      const financePerms = permissions.filter(
        (p) => p.isFinancePosting || isFinancePostingPermission(p.code),
      );
      if (financePerms.length > 0) {
        throw new ForbiddenDomainError(
          'SUPER_ADMIN_FINANCE_FORBIDDEN',
          'Super Administrator cannot hold approve, post, or reverse permissions on money documents',
          { forbiddenPermissions: financePerms.map((p) => p.code) },
        );
      }
    }

    const beforeCodes = role.rolePermissions.map((rp) => rp.permission.code).sort();
    const afterCodes = permissions.map((p) => p.code).sort();

    await this.prisma.runInTransaction(async (tx) => {
      await lockRowForUpdate(tx, 'roles', role.id);
      await tx.rolePermission.deleteMany({ where: { roleId: role.id } });
      if (permissions.length > 0) {
        await tx.rolePermission.createMany({
          data: permissions.map((p) => ({
            roleId: role.id,
            permissionId: p.id,
          })),
        });
      }

      await this.auditService.record(
        {
          actorId: auth.userId,
          requestId: meta.requestId,
          ip: meta.ip,
          action: 'ROLE_PERMISSIONS_UPDATED',
          entityType: 'role',
          entityId: role.id,
          companyId: auth.companyId,
          before: { roleCode: role.code, permissions: beforeCodes },
          after: { roleCode: role.code, permissions: afterCodes },
        },
        tx,
      );
    });

    const allRoles = await this.listRoles(auth);
    return allRoles.find((r) => r.id === role.id)!;
  }

  async updateUserRoles(
    auth: AuthenticatedContext,
    targetUserId: string,
    input: UpdateUserRolesRequest,
    meta: RequestMeta,
  ) {
    const scoped = this.prisma.forScope(auth.scope);
    const targetUser = await scoped.user.findFirst({
      where: { id: targetUserId },
      include: {
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: {
                  include: { permission: true },
                },
              },
            },
          },
        },
      },
    });

    if (!targetUser) {
      throw new NotFoundDomainError('USER_NOT_FOUND', 'User not found');
    }

    const requestedRoleIds = Array.from(new Set(input.roleIds));
    const currentRoleIds = new Set(targetUser.userRoles.map((ur) => ur.roleId));

    const requestedRoles =
      requestedRoleIds.length > 0
        ? await scoped.role.findMany({
            where: { id: { in: requestedRoleIds } },
            include: {
              rolePermissions: {
                include: { permission: true },
              },
            },
          })
        : [];

    if (requestedRoles.length !== requestedRoleIds.length) {
      throw new ValidationDomainError('INVALID_ROLE_IDS', 'One or more roles were not found');
    }

    // Adding any role with finance posting permissions MUST go through dual-admin role_assignment_requests
    const newlyAddedRoles = requestedRoles.filter((r) => !currentRoleIds.has(r.id));
    const addedFinanceRole = newlyAddedRoles.find((r) =>
      r.rolePermissions.some((rp) => rp.permission.isFinancePosting),
    );

    if (addedFinanceRole) {
      throw new ForbiddenDomainError(
        'DUAL_ADMIN_APPROVAL_REQUIRED',
        `Granting finance posting role "${addedFinanceRole.name}" requires second-admin approval through role assignment requests`,
        { roleId: addedFinanceRole.id, roleCode: addedFinanceRole.code },
      );
    }

    const beforeCodes = targetUser.userRoles.map((ur) => ur.role.code).sort();
    const afterCodes = requestedRoles.map((r) => r.code).sort();

    await this.prisma.runInTransaction(async (tx) => {
      await lockRowForUpdate(tx, 'users', targetUser.id);
      await tx.userRole.deleteMany({ where: { userId: targetUser.id } });
      if (requestedRoleIds.length > 0) {
        await tx.userRole.createMany({
          data: requestedRoleIds.map((roleId) => ({
            userId: targetUser.id,
            roleId,
            assignedBy: auth.userId,
          })),
        });
      }

      await this.auditService.record(
        {
          actorId: auth.userId,
          requestId: meta.requestId,
          ip: meta.ip,
          action: 'USER_ROLES_UPDATED',
          entityType: 'user',
          entityId: targetUser.id,
          companyId: auth.companyId,
          before: { roles: beforeCodes },
          after: { roles: afterCodes },
        },
        tx,
      );
    });

    return this.getUser(auth, targetUser.id);
  }

  async listRoleAssignmentRequests(auth: AuthenticatedContext) {
    const scoped = this.prisma.forScope(auth.scope);
    return scoped.roleAssignmentRequest.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        targetUser: { select: { id: true, email: true, fullName: true } },
        role: { select: { id: true, code: true, name: true } },
        requestedBy: { select: { id: true, email: true, fullName: true } },
        reviewedBy: { select: { id: true, email: true, fullName: true } },
      },
    });
  }

  async createRoleAssignmentRequest(
    auth: AuthenticatedContext,
    input: CreateRoleAssignmentRequest,
    meta: RequestMeta,
  ) {
    const scoped = this.prisma.forScope(auth.scope);
    const [targetUser, role] = await Promise.all([
      scoped.user.findFirst({ where: { id: input.targetUserId } }),
      scoped.role.findFirst({ where: { id: input.roleId } }),
    ]);

    if (!targetUser) {
      throw new NotFoundDomainError('USER_NOT_FOUND', 'Target user not found');
    }
    if (!role) {
      throw new NotFoundDomainError('ROLE_NOT_FOUND', 'Role not found');
    }

    const existingPending = await scoped.roleAssignmentRequest.findFirst({
      where: {
        targetUserId: targetUser.id,
        roleId: role.id,
        status: 'PENDING',
      },
    });

    if (existingPending) {
      throw new ConflictDomainError(
        'PENDING_REQUEST_EXISTS',
        'A pending role assignment request already exists for this user and role',
      );
    }

    return this.prisma.runInTransaction(async (tx) => {
      const scopedTx = this.prisma.forScope(auth.scope, tx);
      const created = await scopedTx.roleAssignmentRequest.create({
        data: {
          companyId: auth.companyId,
          targetUserId: targetUser.id,
          roleId: role.id,
          requestedById: auth.userId,
          status: 'PENDING',
          reason: input.reason,
        },
        include: {
          targetUser: { select: { id: true, email: true, fullName: true } },
          role: { select: { id: true, code: true, name: true } },
          requestedBy: { select: { id: true, email: true, fullName: true } },
        },
      });

      await this.auditService.record(
        {
          actorId: auth.userId,
          requestId: meta.requestId,
          ip: meta.ip,
          action: 'ROLE_ASSIGNMENT_REQUESTED',
          entityType: 'role_assignment_request',
          entityId: created.id,
          companyId: auth.companyId,
          after: {
            targetUserId: targetUser.id,
            roleId: role.id,
            roleCode: role.code,
            status: 'PENDING',
          },
          reason: input.reason,
        },
        tx,
      );

      return created;
    });
  }

  async approveRoleAssignmentRequest(
    auth: AuthenticatedContext,
    requestId: string,
    input: ReviewRoleAssignmentRequest,
    meta: RequestMeta,
  ) {
    return this.prisma.runInTransaction(async (tx) => {
      await lockRowForUpdate(tx, 'role_assignment_requests', requestId);
      const scopedTx = this.prisma.forScope(auth.scope, tx);

      const req = await scopedTx.roleAssignmentRequest.findFirst({
        where: { id: requestId },
        include: { role: true, targetUser: true },
      });

      if (!req) {
        throw new NotFoundDomainError(
          'ROLE_REQUEST_NOT_FOUND',
          'Role assignment request not found',
        );
      }

      if (req.status !== 'PENDING') {
        throw new ConflictDomainError(
          'ROLE_REQUEST_NOT_PENDING',
          `Role assignment request is already ${req.status}`,
        );
      }

      if (req.requestedById === auth.userId || req.targetUserId === auth.userId) {
        throw new ForbiddenDomainError(
          'SELF_APPROVAL_FORBIDDEN',
          'A second administrator must approve this role assignment request; self-approval is forbidden',
        );
      }

      const updated = await scopedTx.roleAssignmentRequest.update({
        where: { id: req.id },
        data: {
          status: 'APPROVED',
          reviewedById: auth.userId,
          reviewNote: input.note ?? null,
          reviewedAt: new Date(),
        },
        include: {
          targetUser: { select: { id: true, email: true, fullName: true } },
          role: { select: { id: true, code: true, name: true } },
          requestedBy: { select: { id: true, email: true, fullName: true } },
          reviewedBy: { select: { id: true, email: true, fullName: true } },
        },
      });

      await tx.userRole.upsert({
        where: {
          userId_roleId: {
            userId: req.targetUserId,
            roleId: req.roleId,
          },
        },
        update: {},
        create: {
          userId: req.targetUserId,
          roleId: req.roleId,
          assignedBy: auth.userId,
        },
      });

      await this.auditService.record(
        {
          actorId: auth.userId,
          requestId: meta.requestId,
          ip: meta.ip,
          action: 'ROLE_ASSIGNMENT_APPROVED',
          entityType: 'role_assignment_request',
          entityId: req.id,
          companyId: auth.companyId,
          before: { status: 'PENDING' },
          after: {
            status: 'APPROVED',
            targetUserId: req.targetUserId,
            roleCode: req.role.code,
            reviewedById: auth.userId,
          },
          reason: input.note ?? req.reason,
        },
        tx,
      );

      return updated;
    });
  }

  async rejectRoleAssignmentRequest(
    auth: AuthenticatedContext,
    requestId: string,
    input: ReviewRoleAssignmentRequest,
    meta: RequestMeta,
  ) {
    return this.prisma.runInTransaction(async (tx) => {
      await lockRowForUpdate(tx, 'role_assignment_requests', requestId);
      const scopedTx = this.prisma.forScope(auth.scope, tx);

      const req = await scopedTx.roleAssignmentRequest.findFirst({
        where: { id: requestId },
        include: { role: true },
      });

      if (!req) {
        throw new NotFoundDomainError(
          'ROLE_REQUEST_NOT_FOUND',
          'Role assignment request not found',
        );
      }

      if (req.status !== 'PENDING') {
        throw new ConflictDomainError(
          'ROLE_REQUEST_NOT_PENDING',
          `Role assignment request is already ${req.status}`,
        );
      }

      if (req.requestedById === auth.userId || req.targetUserId === auth.userId) {
        throw new ForbiddenDomainError(
          'SELF_REVIEW_FORBIDDEN',
          'A second administrator must review this role assignment request',
        );
      }

      const updated = await scopedTx.roleAssignmentRequest.update({
        where: { id: req.id },
        data: {
          status: 'REJECTED',
          reviewedById: auth.userId,
          reviewNote: input.note ?? null,
          reviewedAt: new Date(),
        },
        include: {
          targetUser: { select: { id: true, email: true, fullName: true } },
          role: { select: { id: true, code: true, name: true } },
          requestedBy: { select: { id: true, email: true, fullName: true } },
          reviewedBy: { select: { id: true, email: true, fullName: true } },
        },
      });

      await this.auditService.record(
        {
          actorId: auth.userId,
          requestId: meta.requestId,
          ip: meta.ip,
          action: 'ROLE_ASSIGNMENT_REJECTED',
          entityType: 'role_assignment_request',
          entityId: req.id,
          companyId: auth.companyId,
          before: { status: 'PENDING' },
          after: { status: 'REJECTED', reviewedById: auth.userId },
          reason: input.note ?? req.reason,
        },
        tx,
      );

      return updated;
    });
  }

  async getUserAccess(auth: AuthenticatedContext, targetUserId: string) {
    const scoped = this.prisma.forScope(auth.scope);
    const user = await scoped.user.findFirst({
      where: { id: targetUserId },
      select: {
        id: true,
        companyId: true,
        email: true,
        fullName: true,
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
      email: user.email,
      fullName: user.fullName,
      allBranchesAccess: user.allBranchesAccess,
      allProjectsAccess: user.allProjectsAccess,
      branchIds: user.branchAccess.map((b) => b.branchId),
      projectIds: user.projectAccess.map((p) => p.projectId),
    };
  }

  async updateUserAccess(
    auth: AuthenticatedContext,
    targetUserId: string,
    input: UpdateUserAccessRequest,
    meta: RequestMeta,
  ) {
    const before = await this.getUserAccess(auth, targetUserId);
    const branchIds = Array.from(new Set(input.branchIds));
    const projectIds = Array.from(new Set(input.projectIds));

    await this.prisma.runInTransaction(async (tx) => {
      await lockRowForUpdate(tx, 'users', targetUserId);
      const scopedTx = this.prisma.forScope(auth.scope, tx);

      await scopedTx.user.update({
        where: { id: targetUserId },
        data: {
          allBranchesAccess: input.allBranchesAccess,
          allProjectsAccess: input.allProjectsAccess,
        },
      });

      await tx.userBranchAccess.deleteMany({
        where: { userId: targetUserId, companyId: auth.companyId },
      });
      if (branchIds.length > 0) {
        await tx.userBranchAccess.createMany({
          data: branchIds.map((branchId) => ({
            companyId: auth.companyId,
            userId: targetUserId,
            branchId,
            grantedBy: auth.userId,
          })),
        });
      }

      await tx.userProjectAccess.deleteMany({
        where: { userId: targetUserId, companyId: auth.companyId },
      });
      if (projectIds.length > 0) {
        await tx.userProjectAccess.createMany({
          data: projectIds.map((projectId) => ({
            companyId: auth.companyId,
            userId: targetUserId,
            projectId,
            grantedBy: auth.userId,
          })),
        });
      }

      await this.auditService.record(
        {
          actorId: auth.userId,
          requestId: meta.requestId,
          ip: meta.ip,
          action: 'USER_ACCESS_UPDATED',
          entityType: 'user_access',
          entityId: targetUserId,
          companyId: auth.companyId,
          before: {
            allBranchesAccess: before.allBranchesAccess,
            allProjectsAccess: before.allProjectsAccess,
            branchIds: before.branchIds,
            projectIds: before.projectIds,
          },
          after: {
            allBranchesAccess: input.allBranchesAccess,
            allProjectsAccess: input.allProjectsAccess,
            branchIds,
            projectIds,
          },
        },
        tx,
      );
    });

    return this.getUserAccess(auth, targetUserId);
  }

  async searchAuditLogs(auth: AuthenticatedContext, query: AuditLogQuery) {
    const scoped = this.prisma.forScope(auth.scope);
    const where: Prisma.AuditLogWhereInput = {};

    if (query.action) {
      where.action = { contains: query.action, mode: 'insensitive' };
    }
    if (query.entityType) {
      where.entityType = { contains: query.entityType, mode: 'insensitive' };
    }
    if (query.actorId) {
      where.actorId = query.actorId;
    }
    if (query.projectId) {
      where.projectId = query.projectId;
    }
    if (query.from || query.to) {
      where.at = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      };
    }
    if (query.search) {
      where.OR = [
        { action: { contains: query.search, mode: 'insensitive' } },
        { entityType: { contains: query.search, mode: 'insensitive' } },
        { entityId: { contains: query.search, mode: 'insensitive' } },
        { reason: { contains: query.search, mode: 'insensitive' } },
        { requestId: { contains: query.search, mode: 'insensitive' } },
      ];
    }

    const [items, total] = await Promise.all([
      scoped.auditLog.findMany({
        where,
        orderBy: { at: 'desc' },
        take: query.limit,
        skip: query.offset,
      }),
      scoped.auditLog.count({ where }),
    ]);

    return {
      items,
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }
}
