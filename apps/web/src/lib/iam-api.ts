import type {
  CreateRoleAssignmentRequest,
  CreateUserRequest,
  LoginRequest,
  UpdateRolePermissionsRequest,
  UpdateUserAccessRequest,
  UpdateUserRequest,
  UpdateUserRolesRequest,
} from '@buildora/shared';

import { apiClient } from './api-client';

export interface RoleSummary {
  id: string;
  code: string;
  name: string;
  mfaRequired: boolean;
}

export interface UserAccessScope {
  userId: string;
  companyId: string;
  allBranches: boolean;
  branchIds: string[];
  allProjects: boolean;
  projectIds: string[];
}

export interface AuthSessionResponse {
  user: {
    id: string;
    companyId: string;
    email: string;
    fullName: string;
    roles: RoleSummary[];
    permissions: string[];
    scope: UserAccessScope;
  };
  sessionId?: string;
  mfaRequired: boolean;
  mfaEnrolled: boolean;
  mfaVerified: boolean;
}

export interface IamUserRecord {
  id: string;
  companyId: string;
  email: string;
  fullName: string;
  employeePartyId: string | null;
  isActive: boolean;
  allBranchesAccess: boolean;
  allProjectsAccess: boolean;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  roles: RoleSummary[];
  branchIds: string[];
  projectIds: string[];
}

export interface PermissionRecord {
  id: string;
  code: string;
  module: string;
  resource: string;
  action: string;
  description: string;
  isFinancePosting: boolean;
}

export interface RoleMatrixRecord {
  id: string;
  companyId: string;
  code: string;
  name: string;
  description: string | null;
  mfaRequired: boolean;
  isSystem: boolean;
  isReadOnly: boolean;
  userCount: number;
  hasFinancePostingPermissions: boolean;
  permissionCodes: string[];
}

export interface RoleAssignmentRequestRecord {
  id: string;
  companyId: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  reason: string;
  reviewNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
  targetUser: { id: string; email: string; fullName: string };
  role: { id: string; code: string; name: string };
  requestedBy: { id: string; email: string; fullName: string };
  reviewedBy: { id: string; email: string; fullName: string } | null;
}

export interface AuditLogRecord {
  id: string;
  at: string;
  actorId: string | null;
  requestId: string;
  ip: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  companyId: string | null;
  projectId: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
}

export interface ActiveSessionRecord {
  id: string;
  ip: string | null;
  userAgent: string | null;
  mfaVerified: boolean;
  lastActivityAt: string;
  expiresAt: string;
  createdAt: string;
  isCurrent: boolean;
}

export const iamApi = {
  login: (dto: LoginRequest) => apiClient.post<AuthSessionResponse>('/iam/auth/login', dto),
  me: () => apiClient.get<AuthSessionResponse>('/iam/auth/me'),
  logout: () => apiClient.post<{ ok: boolean }>('/iam/auth/logout'),
  logoutOthers: () => apiClient.post<{ revokedCount: number }>('/iam/auth/logout-others'),
  listSessions: () => apiClient.get<ActiveSessionRecord[]>('/iam/auth/sessions'),
  revokeSession: (id: string) => apiClient.delete<{ ok: boolean }>(`/iam/auth/sessions/${id}`),
  startMfaEnroll: () =>
    apiClient.post<{ otpauthUrl: string; qrCodeDataUrl: string; manualEntryKey: string }>(
      '/iam/auth/mfa/enroll',
    ),
  confirmMfaEnroll: (code: string) =>
    apiClient.post<{ recoveryCodes: string[] }>('/iam/auth/mfa/confirm', { code }),
  verifyMfa: (code: string) =>
    apiClient.post<{ mfaVerified: boolean; usedRecoveryCode: boolean }>('/iam/auth/mfa/verify', {
      code,
    }),

  listUsers: () => apiClient.get<IamUserRecord[]>('/iam/users'),
  createUser: (dto: CreateUserRequest) => apiClient.post<IamUserRecord>('/iam/users', dto),
  updateUser: (id: string, dto: UpdateUserRequest) =>
    apiClient.patch<IamUserRecord>(`/iam/users/${id}`, dto),
  updateUserRoles: (id: string, dto: UpdateUserRolesRequest) =>
    apiClient.put<IamUserRecord>(`/iam/users/${id}/roles`, dto),
  updateUserAccess: (id: string, dto: UpdateUserAccessRequest) =>
    apiClient.put(`/iam/users/${id}/access`, dto),

  listPermissions: () => apiClient.get<PermissionRecord[]>('/iam/permissions'),
  listRoles: () => apiClient.get<RoleMatrixRecord[]>('/iam/roles'),
  updateRolePermissions: (roleId: string, dto: UpdateRolePermissionsRequest) =>
    apiClient.put<RoleMatrixRecord>(`/iam/roles/${roleId}/permissions`, dto),

  listRoleRequests: () =>
    apiClient.get<RoleAssignmentRequestRecord[]>('/iam/role-assignment-requests'),
  createRoleRequest: (dto: CreateRoleAssignmentRequest) =>
    apiClient.post<RoleAssignmentRequestRecord>('/iam/role-assignment-requests', dto),
  approveRoleRequest: (id: string, note?: string) =>
    apiClient.post<RoleAssignmentRequestRecord>(`/iam/role-assignment-requests/${id}/approve`, {
      note,
    }),
  rejectRoleRequest: (id: string, note?: string) =>
    apiClient.post<RoleAssignmentRequestRecord>(`/iam/role-assignment-requests/${id}/reject`, {
      note,
    }),

  searchAuditLogs: (params: {
    action?: string;
    entityType?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params.action) qs.set('action', params.action);
    if (params.entityType) qs.set('entityType', params.entityType);
    if (params.search) qs.set('search', params.search);
    if (params.limit !== undefined) qs.set('limit', String(params.limit));
    if (params.offset !== undefined) qs.set('offset', String(params.offset));
    const queryStr = qs.toString();
    return apiClient.get<{
      items: AuditLogRecord[];
      total: number;
      limit: number;
      offset: number;
    }>(`/iam/audit-logs${queryStr ? `?${queryStr}` : ''}`);
  },
};
