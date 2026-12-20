import { ErrorType, type LoginRequest } from '@buildora/shared';
import { HttpStatus, Injectable } from '@nestjs/common';
import * as argon2 from 'argon2';

import { AuditService } from '../../common/audit/audit.service';
import type { AuthenticatedContext } from '../../common/auth/auth-context.types';
import { AppConfigService } from '../../common/config/app-config.service';
import { lockRowForUpdate } from '../../common/database/lock.helpers';
import { PrismaService } from '../../common/database/prisma.service';
import { DomainError, NotFoundDomainError } from '../../common/errors/domain.error';
import {
  buildOtpAuthUrl,
  decryptSecret,
  encryptSecret,
  generateQrDataUrl,
  generateRecoveryCodes,
  generateSessionToken,
  generateTotpSecret,
  hashOpaqueToken,
  hashRecoveryCode,
  verifyTotpCode,
} from '../../common/security/totp.helper';
import { RateLimitService } from './rate-limit.service';
import { ScopeService } from './scope.service';

export const SESSION_COOKIE_NAME = 'buildora_sid';

export interface RequestMeta {
  requestId: string;
  ip: string | null;
  userAgent: string | null;
}

export function computeProgressiveLockoutMs(failedAttempts: number): number {
  if (failedAttempts < 5) return 0;
  if (failedAttempts === 5) return 60_000; // 1 min
  if (failedAttempts === 6) return 5 * 60_000; // 5 min
  if (failedAttempts === 7) return 15 * 60_000; // 15 min
  return 60 * 60_000; // 60 min
}

function invalidCredentialsError(): DomainError {
  return new DomainError({
    type: ErrorType.UNAUTHORIZED,
    code: 'INVALID_CREDENTIALS',
    message: 'Invalid email or password',
    httpStatus: HttpStatus.UNAUTHORIZED,
  });
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly scopeService: ScopeService,
    private readonly auditService: AuditService,
    private readonly rateLimitService: RateLimitService,
  ) {}

  async login(
    input: LoginRequest,
    meta: RequestMeta,
  ): Promise<{
    sessionToken: string;
    context: AuthenticatedContext;
    mfaEnrolled: boolean;
  }> {
    const email = input.email.trim().toLowerCase();
    this.rateLimitService.consume(`login:${meta.ip ?? 'unknown'}:${email}`);

    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!user || !user.isActive) {
      await this.auditService.record({
        actorId: user?.id ?? null,
        requestId: meta.requestId,
        ip: meta.ip,
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'session',
        companyId: user?.companyId ?? null,
        reason: !user ? 'unknown_email' : 'inactive_user',
      });
      throw invalidCredentialsError();
    }

    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      await this.auditService.record({
        actorId: user.id,
        requestId: meta.requestId,
        ip: meta.ip,
        action: 'AUTH_LOGIN_LOCKED',
        entityType: 'user',
        entityId: user.id,
        companyId: user.companyId,
        reason: `account_locked_until_${user.lockedUntil.toISOString()}`,
      });
      // Generic error so lockout state cannot be used to enumerate valid accounts
      throw invalidCredentialsError();
    }

    const passwordMatches = await argon2
      .verify(user.passwordHash, input.password)
      .catch(() => false);
    if (!passwordMatches) {
      await this.prisma.runInTransaction(async (tx) => {
        await lockRowForUpdate(tx, 'users', user.id);
        const fresh = await tx.user.findUnique({ where: { id: user.id } });
        if (!fresh) return;
        const nextAttempts = fresh.failedLoginAttempts + 1;
        const lockoutMs = computeProgressiveLockoutMs(nextAttempts);
        const lockedUntil = lockoutMs > 0 ? new Date(Date.now() + lockoutMs) : null;

        await tx.user.update({
          where: { id: user.id },
          data: {
            failedLoginAttempts: nextAttempts,
            lockedUntil,
          },
        });

        await this.auditService.record(
          {
            actorId: user.id,
            requestId: meta.requestId,
            ip: meta.ip,
            action: 'AUTH_LOGIN_FAILED',
            entityType: 'user',
            entityId: user.id,
            companyId: user.companyId,
            after: {
              failedLoginAttempts: nextAttempts,
              lockedUntil: lockedUntil?.toISOString() ?? null,
            },
            reason: 'invalid_password',
          },
          tx,
        );
      });

      throw invalidCredentialsError();
    }

    const effective = await this.scopeService.getEffectiveAccess(user.id);
    const requiresMfaChallenge = effective.mfaRequired || user.mfaEnabled;

    const rawToken = generateSessionToken();
    const tokenHash = hashOpaqueToken(rawToken);
    const expiresAt = new Date(now.getTime() + this.config.sessionAbsoluteTimeoutMs);

    const session = await this.prisma.runInTransaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: 0,
          lockedUntil: null,
          lastLoginAt: now,
        },
      });

      const created = await tx.session.create({
        data: {
          userId: user.id,
          companyId: user.companyId,
          tokenHash,
          mfaVerified: !requiresMfaChallenge,
          ip: meta.ip,
          userAgent: meta.userAgent,
          lastActivityAt: now,
          expiresAt,
        },
      });

      await this.auditService.record(
        {
          actorId: user.id,
          requestId: meta.requestId,
          ip: meta.ip,
          action: 'AUTH_LOGIN_SUCCESS',
          entityType: 'session',
          entityId: created.id,
          companyId: user.companyId,
          after: {
            mfaRequired: effective.mfaRequired,
            mfaEnabled: user.mfaEnabled,
            mfaVerified: created.mfaVerified,
          },
        },
        tx,
      );

      return created;
    });

    const context: AuthenticatedContext = {
      sessionId: session.id,
      userId: user.id,
      companyId: user.companyId,
      email: user.email,
      fullName: user.fullName,
      mfaEnabled: user.mfaEnabled,
      mfaRequired: effective.mfaRequired,
      mfaVerified: session.mfaVerified,
      roles: effective.roles,
      permissions: effective.permissions,
      scope: effective.scope,
    };

    return {
      sessionToken: rawToken,
      context,
      mfaEnrolled: user.mfaEnabled,
    };
  }

  async resolveSession(rawToken: string): Promise<AuthenticatedContext | null> {
    const tokenHash = hashOpaqueToken(rawToken);
    const session = await this.prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          select: {
            id: true,
            companyId: true,
            email: true,
            fullName: true,
            isActive: true,
            mfaEnabled: true,
          },
        },
      },
    });

    if (!session || session.revokedAt !== null || !session.user.isActive) {
      return null;
    }

    const now = new Date();
    const idleCutoff = new Date(
      session.lastActivityAt.getTime() + this.config.sessionIdleTimeoutMs,
    );

    if (session.expiresAt <= now || idleCutoff <= now) {
      await this.prisma.session.update({
        where: { id: session.id },
        data: { revokedAt: now },
      });
      return null;
    }

    // Update sliding idle activity timestamp
    await this.prisma.session.update({
      where: { id: session.id },
      data: { lastActivityAt: now },
    });

    const effective = await this.scopeService.getEffectiveAccess(session.user.id);

    return {
      sessionId: session.id,
      userId: session.user.id,
      companyId: session.user.companyId,
      email: session.user.email,
      fullName: session.user.fullName,
      mfaEnabled: session.user.mfaEnabled,
      mfaRequired: effective.mfaRequired,
      mfaVerified: session.mfaVerified,
      roles: effective.roles,
      permissions: effective.permissions,
      scope: effective.scope,
    };
  }

  async logout(auth: AuthenticatedContext, meta: RequestMeta): Promise<void> {
    await this.prisma.runInTransaction(async (tx) => {
      await tx.session.updateMany({
        where: { id: auth.sessionId, userId: auth.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      await this.auditService.record(
        {
          actorId: auth.userId,
          requestId: meta.requestId,
          ip: meta.ip,
          action: 'AUTH_LOGOUT',
          entityType: 'session',
          entityId: auth.sessionId,
          companyId: auth.companyId,
        },
        tx,
      );
    });
  }

  async logoutOtherDevices(
    auth: AuthenticatedContext,
    meta: RequestMeta,
  ): Promise<{ revokedCount: number }> {
    const result = await this.prisma.runInTransaction(async (tx) => {
      const updated = await tx.session.updateMany({
        where: {
          userId: auth.userId,
          companyId: auth.companyId,
          id: { not: auth.sessionId },
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });

      await this.auditService.record(
        {
          actorId: auth.userId,
          requestId: meta.requestId,
          ip: meta.ip,
          action: 'AUTH_LOGOUT_OTHERS',
          entityType: 'session',
          entityId: auth.sessionId,
          companyId: auth.companyId,
          after: { revokedCount: updated.count },
        },
        tx,
      );

      return { revokedCount: updated.count };
    });

    return result;
  }

  async listMySessions(auth: AuthenticatedContext) {
    const scoped = this.prisma.forScope(auth.scope);
    const sessions = await scoped.session.findMany({
      where: {
        userId: auth.userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { lastActivityAt: 'desc' },
      select: {
        id: true,
        ip: true,
        userAgent: true,
        mfaVerified: true,
        lastActivityAt: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    return sessions.map((s) => ({
      ...s,
      isCurrent: s.id === auth.sessionId,
    }));
  }

  async revokeMySession(
    auth: AuthenticatedContext,
    targetSessionId: string,
    meta: RequestMeta,
  ): Promise<void> {
    const scoped = this.prisma.forScope(auth.scope);
    const session = await scoped.session.findFirst({
      where: { id: targetSessionId, userId: auth.userId, revokedAt: null },
    });

    if (!session) {
      throw new NotFoundDomainError('SESSION_NOT_FOUND', 'Active session not found');
    }

    await this.prisma.runInTransaction(async (tx) => {
      await tx.session.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });

      await this.auditService.record(
        {
          actorId: auth.userId,
          requestId: meta.requestId,
          ip: meta.ip,
          action: 'AUTH_SESSION_REVOKED',
          entityType: 'session',
          entityId: session.id,
          companyId: auth.companyId,
        },
        tx,
      );
    });
  }

  async startMfaEnrollment(
    auth: AuthenticatedContext,
    meta: RequestMeta,
  ): Promise<{ otpauthUrl: string; qrCodeDataUrl: string; manualEntryKey: string }> {
    const secret = generateTotpSecret();
    const encrypted = encryptSecret(secret, this.config.mfaEncryptionKey);
    const otpauthUrl = buildOtpAuthUrl({
      issuer: 'Buildora ERP',
      accountName: auth.email,
      secretBase32: secret,
    });
    const qrCodeDataUrl = await generateQrDataUrl(otpauthUrl);

    await this.prisma.runInTransaction(async (tx) => {
      await tx.user.update({
        where: { id: auth.userId },
        data: { mfaPendingSecretEncrypted: encrypted },
      });

      await this.auditService.record(
        {
          actorId: auth.userId,
          requestId: meta.requestId,
          ip: meta.ip,
          action: 'AUTH_MFA_ENROLL_STARTED',
          entityType: 'user',
          entityId: auth.userId,
          companyId: auth.companyId,
        },
        tx,
      );
    });

    return {
      otpauthUrl,
      qrCodeDataUrl,
      manualEntryKey: secret,
    };
  }

  async confirmMfaEnrollment(
    auth: AuthenticatedContext,
    code: string,
    meta: RequestMeta,
  ): Promise<{ recoveryCodes: string[] }> {
    this.rateLimitService.consume(`mfa:${auth.userId}`);

    const user = await this.prisma.user.findUnique({ where: { id: auth.userId } });
    if (!user || !user.mfaPendingSecretEncrypted) {
      throw new DomainError({
        type: ErrorType.DOMAIN_ERROR,
        code: 'MFA_ENROLLMENT_NOT_STARTED',
        message: 'Start MFA enrollment before confirming a verification code',
        httpStatus: HttpStatus.BAD_REQUEST,
      });
    }

    const secret = decryptSecret(user.mfaPendingSecretEncrypted, this.config.mfaEncryptionKey);
    if (!verifyTotpCode(secret, code)) {
      await this.auditService.record({
        actorId: auth.userId,
        requestId: meta.requestId,
        ip: meta.ip,
        action: 'AUTH_MFA_FAILED',
        entityType: 'user',
        entityId: auth.userId,
        companyId: auth.companyId,
        reason: 'invalid_enrollment_totp',
      });
      throw new DomainError({
        type: ErrorType.UNAUTHORIZED,
        code: 'INVALID_MFA_CODE',
        message: 'Invalid verification code',
        httpStatus: HttpStatus.UNAUTHORIZED,
      });
    }

    const recoveryCodes = generateRecoveryCodes(8);
    const recoveryHashes = recoveryCodes.map((c) => hashRecoveryCode(c));

    await this.prisma.runInTransaction(async (tx) => {
      await tx.user.update({
        where: { id: auth.userId },
        data: {
          mfaEnabled: true,
          mfaSecretEncrypted: user.mfaPendingSecretEncrypted,
          mfaPendingSecretEncrypted: null,
          mfaRecoveryCodesHash: recoveryHashes,
        },
      });

      await tx.session.update({
        where: { id: auth.sessionId },
        data: { mfaVerified: true },
      });

      await this.auditService.record(
        {
          actorId: auth.userId,
          requestId: meta.requestId,
          ip: meta.ip,
          action: 'AUTH_MFA_ENROLLED',
          entityType: 'user',
          entityId: auth.userId,
          companyId: auth.companyId,
          after: { mfaEnabled: true, recoveryCodesIssued: recoveryCodes.length },
        },
        tx,
      );
    });

    return { recoveryCodes };
  }

  async verifyMfa(
    auth: AuthenticatedContext,
    code: string,
    meta: RequestMeta,
  ): Promise<{ mfaVerified: true; usedRecoveryCode: boolean }> {
    this.rateLimitService.consume(`mfa:${auth.userId}`);

    return this.prisma.runInTransaction(async (tx) => {
      await lockRowForUpdate(tx, 'users', auth.userId);
      const user = await tx.user.findUnique({ where: { id: auth.userId } });

      if (!user || !user.mfaEnabled || !user.mfaSecretEncrypted) {
        throw new DomainError({
          type: ErrorType.FORBIDDEN,
          code: 'MFA_ENROLLMENT_REQUIRED',
          message: 'MFA must be enrolled before verification',
          httpStatus: HttpStatus.FORBIDDEN,
        });
      }

      const secret = decryptSecret(user.mfaSecretEncrypted, this.config.mfaEncryptionKey);
      let verified = verifyTotpCode(secret, code);
      let usedRecoveryCode = false;

      if (!verified && Array.isArray(user.mfaRecoveryCodesHash)) {
        const storedHashes = user.mfaRecoveryCodesHash.filter(
          (item): item is string => typeof item === 'string',
        );
        const candidateHash = hashRecoveryCode(code);
        const matchIndex = storedHashes.indexOf(candidateHash);
        if (matchIndex !== -1) {
          verified = true;
          usedRecoveryCode = true;
          const remaining = storedHashes.filter((_, idx) => idx !== matchIndex);
          await tx.user.update({
            where: { id: user.id },
            data: { mfaRecoveryCodesHash: remaining },
          });
        }
      }

      if (!verified) {
        await this.auditService.record(
          {
            actorId: auth.userId,
            requestId: meta.requestId,
            ip: meta.ip,
            action: 'AUTH_MFA_FAILED',
            entityType: 'session',
            entityId: auth.sessionId,
            companyId: auth.companyId,
            reason: 'invalid_totp_or_recovery_code',
          },
          tx,
        );
        throw new DomainError({
          type: ErrorType.UNAUTHORIZED,
          code: 'INVALID_MFA_CODE',
          message: 'Invalid verification code',
          httpStatus: HttpStatus.UNAUTHORIZED,
        });
      }

      await tx.session.update({
        where: { id: auth.sessionId },
        data: { mfaVerified: true },
      });

      await this.auditService.record(
        {
          actorId: auth.userId,
          requestId: meta.requestId,
          ip: meta.ip,
          action: 'AUTH_MFA_VERIFIED',
          entityType: 'session',
          entityId: auth.sessionId,
          companyId: auth.companyId,
          after: { usedRecoveryCode },
        },
        tx,
      );

      return { mfaVerified: true as const, usedRecoveryCode };
    });
  }
}
