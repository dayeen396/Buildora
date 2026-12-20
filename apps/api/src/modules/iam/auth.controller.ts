import { loginRequestSchema, mfaVerifyRequestSchema } from '@buildora/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';

import type { AuthenticatedContext } from '../../common/auth/auth-context.types';
import { AllowUnverifiedMfa, CurrentUser, Public } from '../../common/auth/auth.decorators';
import { AppConfigService } from '../../common/config/app-config.service';
import { AuthService, type RequestMeta, SESSION_COOKIE_NAME } from './auth.service';

function extractRequestMeta(req: Request): RequestMeta {
  const reqIdRaw = (req as { id?: unknown }).id ?? req.headers['x-request-id'];
  const requestId = typeof reqIdRaw === 'string' && reqIdRaw.length > 0 ? reqIdRaw : randomUUID();
  return {
    requestId,
    ip: req.ip ?? req.socket?.remoteAddress ?? null,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  };
}

@ApiTags('IAM - Auth')
@Controller('iam/auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: AppConfigService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate with email/password and establish session cookie' })
  async login(
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const dto = loginRequestSchema.parse(body);
    const result = await this.authService.login(dto, extractRequestMeta(req));

    res.cookie(SESSION_COOKIE_NAME, result.sessionToken, {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: 'lax',
      path: '/',
      maxAge: this.config.sessionAbsoluteTimeoutMs,
    });

    return {
      user: {
        id: result.context.userId,
        companyId: result.context.companyId,
        email: result.context.email,
        fullName: result.context.fullName,
        roles: result.context.roles,
        permissions: result.context.mfaVerified ? result.context.permissions : [],
        scope: result.context.scope,
      },
      mfaRequired: result.context.mfaRequired || result.mfaEnrolled,
      mfaEnrolled: result.mfaEnrolled,
      mfaVerified: result.context.mfaVerified,
    };
  }

  @AllowUnverifiedMfa()
  @Get('me')
  @ApiOperation({
    summary: 'Return current authenticated user, roles, permissions, and MFA status',
  })
  me(@CurrentUser() auth: AuthenticatedContext) {
    return {
      user: {
        id: auth.userId,
        companyId: auth.companyId,
        email: auth.email,
        fullName: auth.fullName,
        roles: auth.roles,
        permissions: auth.mfaVerified ? auth.permissions : [],
        scope: auth.scope,
      },
      sessionId: auth.sessionId,
      mfaRequired: auth.mfaRequired || auth.mfaEnabled,
      mfaEnrolled: auth.mfaEnabled,
      mfaVerified: auth.mfaVerified,
    };
  }

  @AllowUnverifiedMfa()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke current session and clear session cookie' })
  async logout(
    @CurrentUser() auth: AuthenticatedContext,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.authService.logout(auth, extractRequestMeta(req));
    res.clearCookie(SESSION_COOKIE_NAME, {
      httpOnly: true,
      secure: this.config.cookieSecure,
      sameSite: 'lax',
      path: '/',
    });
    return { ok: true };
  }

  @Post('logout-others')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remotely sign out all other active device sessions' })
  async logoutOthers(@CurrentUser() auth: AuthenticatedContext, @Req() req: Request) {
    return this.authService.logoutOtherDevices(auth, extractRequestMeta(req));
  }

  @Get('sessions')
  @ApiOperation({ summary: 'List active sessions for the current user' })
  async listSessions(@CurrentUser() auth: AuthenticatedContext) {
    return this.authService.listMySessions(auth);
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke a specific active session belonging to the current user' })
  async revokeSession(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') sessionId: string,
    @Req() req: Request,
  ) {
    await this.authService.revokeMySession(auth, sessionId, extractRequestMeta(req));
    return { ok: true };
  }

  @AllowUnverifiedMfa()
  @Post('mfa/enroll')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Generate TOTP secret and QR code for MFA enrollment' })
  async startMfaEnrollment(@CurrentUser() auth: AuthenticatedContext, @Req() req: Request) {
    return this.authService.startMfaEnrollment(auth, extractRequestMeta(req));
  }

  @AllowUnverifiedMfa()
  @Post('mfa/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify first TOTP code to activate MFA and issue recovery codes' })
  async confirmMfaEnrollment(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const dto = mfaVerifyRequestSchema.parse(body);
    return this.authService.confirmMfaEnrollment(auth, dto.code, extractRequestMeta(req));
  }

  @AllowUnverifiedMfa()
  @Post('mfa/verify')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify TOTP or single-use recovery code for current session' })
  async verifyMfa(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const dto = mfaVerifyRequestSchema.parse(body);
    return this.authService.verifyMfa(auth, dto.code, extractRequestMeta(req));
  }
}
