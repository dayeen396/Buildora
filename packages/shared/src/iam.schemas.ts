import { z } from 'zod';

export const loginRequestSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const mfaVerifyRequestSchema = z.object({
  code: z.string().trim().min(6).max(32),
});

export type MfaVerifyRequest = z.infer<typeof mfaVerifyRequestSchema>;

export const createUserRequestSchema = z.object({
  email: z.string().trim().email(),
  fullName: z.string().trim().min(2).max(120),
  password: z.string().min(10).max(128),
  employeePartyId: z.string().uuid().nullable().optional(),
  allBranchesAccess: z.boolean().optional().default(false),
  allProjectsAccess: z.boolean().optional().default(false),
  roleIds: z.array(z.string().uuid()).optional().default([]),
});

export type CreateUserRequest = z.infer<typeof createUserRequestSchema>;

export const updateUserRequestSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  isActive: z.boolean().optional(),
  employeePartyId: z.string().uuid().nullable().optional(),
  allBranchesAccess: z.boolean().optional(),
  allProjectsAccess: z.boolean().optional(),
  password: z.string().min(10).max(128).optional(),
});

export type UpdateUserRequest = z.infer<typeof updateUserRequestSchema>;

export const updateRolePermissionsRequestSchema = z.object({
  permissionCodes: z.array(z.string().min(1)),
});

export type UpdateRolePermissionsRequest = z.infer<typeof updateRolePermissionsRequestSchema>;

export const updateUserRolesRequestSchema = z.object({
  roleIds: z.array(z.string().uuid()),
});

export type UpdateUserRolesRequest = z.infer<typeof updateUserRolesRequestSchema>;

export const updateUserAccessRequestSchema = z.object({
  allBranchesAccess: z.boolean(),
  allProjectsAccess: z.boolean(),
  branchIds: z.array(z.string().uuid()),
  projectIds: z.array(z.string().uuid()),
});

export type UpdateUserAccessRequest = z.infer<typeof updateUserAccessRequestSchema>;

export const createRoleAssignmentRequestSchema = z.object({
  targetUserId: z.string().uuid(),
  roleId: z.string().uuid(),
  reason: z.string().trim().min(5).max(500),
});

export type CreateRoleAssignmentRequest = z.infer<typeof createRoleAssignmentRequestSchema>;

export const reviewRoleAssignmentRequestSchema = z.object({
  note: z.string().trim().max(500).optional(),
});

export type ReviewRoleAssignmentRequest = z.infer<typeof reviewRoleAssignmentRequestSchema>;

export const auditLogQuerySchema = z.object({
  action: z.string().trim().optional(),
  entityType: z.string().trim().optional(),
  actorId: z.string().uuid().optional(),
  projectId: z.string().uuid().optional(),
  search: z.string().trim().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  offset: z.coerce.number().int().min(0).optional().default(0),
});

export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;
