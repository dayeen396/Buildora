import { ErrorType } from '@buildora/shared';
import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { RequestWithAuth } from '../../../common/auth/auth-context.types';
import { IS_PUBLIC_KEY, REQUIRED_PERMISSIONS_KEY } from '../../../common/auth/auth.decorators';
import { DomainError } from '../../../common/errors/domain.error';

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') {
      return true;
    }

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }

    const requiredPermissions = this.reflector.getAllAndOverride<string[] | undefined>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const req = context.switchToHttp().getRequest<RequestWithAuth>();
    const auth = req.auth;
    if (!auth) {
      throw new DomainError({
        type: ErrorType.UNAUTHORIZED,
        code: 'UNAUTHORIZED',
        message: 'Authentication required',
        httpStatus: HttpStatus.UNAUTHORIZED,
      });
    }

    const granted = new Set(auth.permissions);
    const missing = requiredPermissions.filter((perm) => !granted.has(perm));

    if (missing.length > 0) {
      throw new DomainError({
        type: ErrorType.FORBIDDEN,
        code: 'PERMISSION_DENIED',
        message: 'You do not have the required permission for this action',
        httpStatus: HttpStatus.FORBIDDEN,
        details: { missingPermissions: missing },
      });
    }

    return true;
  }
}
