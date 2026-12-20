import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';

import { AuditInterceptor } from './common/audit/audit.interceptor';
import { AuditModule } from './common/audit/audit.module';
import { AppConfigModule } from './common/config/config.module';
import { DatabaseModule } from './common/database/database.module';
import { GlobalExceptionFilter } from './common/errors/global-exception.filter';
import { LoggingModule } from './common/logging/logging.module';
import { HealthModule } from './modules/health';
import { CsrfOriginGuard, IamModule, PermissionGuard, SessionAuthGuard } from './modules/iam';

@Module({
  imports: [AppConfigModule, LoggingModule, DatabaseModule, AuditModule, HealthModule, IamModule],
  providers: [
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
    {
      provide: APP_GUARD,
      useClass: CsrfOriginGuard,
    },
    {
      provide: APP_GUARD,
      useClass: SessionAuthGuard,
    },
    {
      provide: APP_GUARD,
      useClass: PermissionGuard,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: AuditInterceptor,
    },
  ],
})
export class AppModule {}
