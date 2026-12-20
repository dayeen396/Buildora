import type { Request } from 'express';

export interface UserAccessScope {
  userId: string;
  companyId: string;
  allBranches: boolean;
  branchIds: string[];
  allProjects: boolean;
  projectIds: string[];
}

export interface AuthenticatedContext {
  sessionId: string;
  userId: string;
  companyId: string;
  email: string;
  fullName: string;
  mfaEnabled: boolean;
  mfaRequired: boolean;
  mfaVerified: boolean;
  roles: Array<{ id: string; code: string; name: string; mfaRequired: boolean }>;
  permissions: string[];
  scope: UserAccessScope;
}

export interface RequestWithAuth extends Request {
  auth?: AuthenticatedContext;
  requestId?: string;
}
