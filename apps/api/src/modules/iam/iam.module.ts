import { Module } from '@nestjs/common';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { CsrfOriginGuard } from './guards/csrf-origin.guard';
import { PermissionGuard } from './guards/permission.guard';
import { SessionAuthGuard } from './guards/session-auth.guard';
import { IamAdminService } from './iam-admin.service';
import { IamController } from './iam.controller';
import { RateLimitService } from './rate-limit.service';
import { ScopeService } from './scope.service';

@Module({
  controllers: [AuthController, IamController],
  providers: [
    ScopeService,
    RateLimitService,
    AuthService,
    IamAdminService,
    CsrfOriginGuard,
    SessionAuthGuard,
    PermissionGuard,
  ],
  exports: [
    ScopeService,
    RateLimitService,
    AuthService,
    IamAdminService,
    CsrfOriginGuard,
    SessionAuthGuard,
    PermissionGuard,
  ],
})
export class IamModule {}
