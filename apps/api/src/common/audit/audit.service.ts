import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { type DbTransactionClient, PrismaService } from '../database/prisma.service';

const SENSITIVE_AUDIT_KEYS = new Set([
  'password',
  'passwordHash',
  'password_hash',
  'token',
  'tokenHash',
  'token_hash',
  'accessToken',
  'refreshToken',
  'mfaSecretEncrypted',
  'mfa_secret_encrypted',
  'mfaPendingSecretEncrypted',
  'mfa_pending_secret_encrypted',
  'mfaRecoveryCodesHash',
  'mfa_recovery_codes_hash',
  'secret',
  'nid',
  'nidNumber',
  'nid_number',
  'bankAccount',
  'bankAccountNumber',
  'bank_account_number',
]);

export function sanitizeAuditPayload(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditPayload(item) ?? null) as Prisma.InputJsonValue;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object') {
    const sanitized: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_AUDIT_KEYS.has(key)) {
        sanitized[key] = '[REDACTED]';
      } else if (val !== undefined) {
        sanitized[key] = val === null ? null : sanitizeAuditPayload(val);
      }
    }
    return sanitized as Prisma.InputJsonValue;
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  return String(value);
}

export interface AuditLogInput {
  actorId?: string | null;
  requestId: string;
  ip?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  companyId?: string | null;
  projectId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(input: AuditLogInput, tx?: DbTransactionClient): Promise<void> {
    const client = tx ?? this.prisma;
    const beforeVal = sanitizeAuditPayload(input.before);
    const afterVal = sanitizeAuditPayload(input.after);

    await client.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        requestId: input.requestId,
        ip: input.ip ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        companyId: input.companyId ?? null,
        projectId: input.projectId ?? null,
        before: beforeVal !== undefined ? beforeVal : Prisma.JsonNull,
        after: afterVal !== undefined ? afterVal : Prisma.JsonNull,
        reason: input.reason ?? null,
      },
    });
  }
}
