import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';

import type { AuthenticatedContext, RequestWithAuth } from './auth-context.types';

export const IS_PUBLIC_KEY = 'iam:is_public';
export const ALLOW_UNVERIFIED_MFA_KEY = 'iam:allow_unverified_mfa';
export const REQUIRED_PERMISSIONS_KEY = 'iam:required_permissions';
export const AUDITED_META_KEY = 'audit:meta';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const AllowUnverifiedMfa = () => SetMetadata(ALLOW_UNVERIFIED_MFA_KEY, true);

export const RequirePermission = (...permissions: string[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);

export interface AuditDecoratorMetadata {
  action: string;
  entityType: string;
}

export const Audited = (meta: AuditDecoratorMetadata) => SetMetadata(AUDITED_META_KEY, meta);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedContext => {
    const req = ctx.switchToHttp().getRequest<RequestWithAuth>();
    if (!req.auth) {
      throw new Error('CurrentUser decorator used without authenticated context');
    }
    return req.auth;
  },
);
