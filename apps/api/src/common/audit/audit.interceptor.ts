import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { randomUUID } from 'node:crypto';
import { type Observable, tap } from 'rxjs';

import type { RequestWithAuth } from '../auth/auth-context.types';
import { AUDITED_META_KEY, type AuditDecoratorMetadata } from '../auth/auth.decorators';
import { AuditService } from './audit.service';

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly auditService: AuditService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const meta = this.reflector.getAllAndOverride<AuditDecoratorMetadata | undefined>(
      AUDITED_META_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!meta) {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest<RequestWithAuth>();
    const reqIdRaw = (req as { id?: unknown }).id ?? req.headers['x-request-id'];
    const requestId = typeof reqIdRaw === 'string' && reqIdRaw.length > 0 ? reqIdRaw : randomUUID();
    const ip = req.ip ?? req.socket?.remoteAddress ?? null;

    return next.handle().pipe(
      tap((responseBody) => {
        const auth = req.auth;
        const entityId =
          (typeof req.params?.['id'] === 'string' ? req.params['id'] : null) ??
          (responseBody &&
          typeof responseBody === 'object' &&
          'id' in responseBody &&
          typeof (responseBody as { id?: unknown }).id === 'string'
            ? (responseBody as { id: string }).id
            : null);

        void this.auditService
          .record({
            actorId: auth?.userId ?? null,
            requestId,
            ip,
            action: meta.action,
            entityType: meta.entityType,
            entityId,
            companyId: auth?.companyId ?? null,
            after: responseBody,
          })
          .catch(() => {
            // Never crash response delivery if passive interceptor logging fails
          });
      }),
    );
  }
}
