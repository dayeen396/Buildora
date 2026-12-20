import { ErrorType } from '@buildora/shared';
import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import type { Request } from 'express';

import { AppConfigService } from '../../../common/config/app-config.service';
import { DomainError } from '../../../common/errors/domain.error';

const SAFE_HTTP_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function extractOriginFromReferer(referer: string): string | null {
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

@Injectable()
export class CsrfOriginGuard implements CanActivate {
  constructor(private readonly config: AppConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') {
      return true;
    }

    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_HTTP_METHODS.has(req.method.toUpperCase())) {
      return true;
    }

    const originHeader = req.headers.origin;
    const refererHeader = req.headers.referer;

    const candidateOrigin =
      typeof originHeader === 'string' && originHeader.length > 0
        ? originHeader
        : typeof refererHeader === 'string' && refererHeader.length > 0
          ? extractOriginFromReferer(refererHeader)
          : null;

    if (!candidateOrigin) {
      // Non-browser API clients without Origin/Referer headers are permitted when not carrying mismatched browser origin
      return true;
    }

    const allowed = new Set(this.config.allowedOrigins);
    if (!allowed.has(candidateOrigin)) {
      throw new DomainError({
        type: ErrorType.FORBIDDEN,
        code: 'CSRF_ORIGIN_MISMATCH',
        message: 'Cross-site request origin is not allowed',
        httpStatus: HttpStatus.FORBIDDEN,
        details: { origin: candidateOrigin },
      });
    }

    return true;
  }
}
