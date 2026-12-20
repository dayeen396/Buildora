import { ErrorType } from '@buildora/shared';
import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';

import type { RequestWithAuth } from '../../../common/auth/auth-context.types';
import { ALLOW_UNVERIFIED_MFA_KEY, IS_PUBLIC_KEY } from '../../../common/auth/auth.decorators';
import { DomainError } from '../../../common/errors/domain.error';
import { AuthService, SESSION_COOKIE_NAME } from '../auth.service';

@Injectable()
export class SessionAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authService: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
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

    const req = context.switchToHttp().getRequest<RequestWithAuth>();
    const cookies = (req.cookies ?? {}) as Record<string, unknown>;
    const rawToken = cookies[SESSION_COOKIE_NAME];

    if (typeof rawToken !== 'string' || rawToken.length === 0) {
      throw new DomainError({
        type: ErrorType.UNAUTHORIZED,
        code: 'UNAUTHORIZED',
        message: 'Authentication required',
        httpStatus: HttpStatus.UNAUTHORIZED,
      });
    }

    const auth = await this.authService.resolveSession(rawToken);
    if (!auth) {
      throw new DomainError({
        type: ErrorType.UNAUTHORIZED,
        code: 'SESSION_EXPIRED',
        message: 'Your session has expired. Please sign in again.',
        httpStatus: HttpStatus.UNAUTHORIZED,
      });
    }

    req.auth = auth;

    const allowUnverifiedMfa = this.reflector.getAllAndOverride<boolean>(ALLOW_UNVERIFIED_MFA_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!allowUnverifiedMfa && (auth.mfaRequired || auth.mfaEnabled) && !auth.mfaVerified) {
      throw new DomainError({
        type: ErrorType.FORBIDDEN,
        code: auth.mfaEnabled ? 'MFA_REQUIRED' : 'MFA_ENROLLMENT_REQUIRED',
        message: auth.mfaEnabled
          ? 'Multi-factor authentication verification is required'
          : 'Your role requires MFA enrollment before accessing the system',
        httpStatus: HttpStatus.FORBIDDEN,
      });
    }

    return true;
  }
}
