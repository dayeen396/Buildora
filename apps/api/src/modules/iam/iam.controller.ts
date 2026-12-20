import {
  auditLogQuerySchema,
  createRoleAssignmentRequestSchema,
  createUserRequestSchema,
  reviewRoleAssignmentRequestSchema,
  updateRolePermissionsRequestSchema,
  updateUserAccessRequestSchema,
  updateUserRequestSchema,
  updateUserRolesRequestSchema,
} from '@buildora/shared';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { randomUUID } from 'node:crypto';

import type { AuthenticatedContext } from '../../common/auth/auth-context.types';
import { Audited, CurrentUser, RequirePermission } from '../../common/auth/auth.decorators';
import type { RequestMeta } from './auth.service';
import { IamAdminService } from './iam-admin.service';

function extractRequestMeta(req: Request): RequestMeta {
  const reqIdRaw = (req as { id?: unknown }).id ?? req.headers['x-request-id'];
  const requestId = typeof reqIdRaw === 'string' && reqIdRaw.length > 0 ? reqIdRaw : randomUUID();
  return {
    requestId,
    ip: req.ip ?? req.socket?.remoteAddress ?? null,
    userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : null,
  };
}

@ApiTags('IAM - Administration & Audit')
@Controller('iam')
export class IamController {
  constructor(private readonly iamAdmin: IamAdminService) {}

  @Get('users')
  @RequirePermission('iam.users.view')
  @ApiOperation({ summary: 'List users in the current company' })
  listUsers(@CurrentUser() auth: AuthenticatedContext) {
    return this.iamAdmin.listUsers(auth);
  }

  @Get('users/:id')
  @RequirePermission('iam.users.view')
  @ApiOperation({ summary: 'Get a single user in the current company' })
  getUser(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    return this.iamAdmin.getUser(auth, id);
  }

  @Post('users')
  @RequirePermission('iam.users.create')
  @ApiOperation({ summary: 'Create a user in the current company' })
  createUser(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const dto = createUserRequestSchema.parse(body);
    return this.iamAdmin.createUser(auth, dto, extractRequestMeta(req));
  }

  @Patch('users/:id')
  @RequirePermission('iam.users.manage')
  @ApiOperation({ summary: 'Update a user in the current company' })
  updateUser(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const dto = updateUserRequestSchema.parse(body);
    return this.iamAdmin.updateUser(auth, id, dto, extractRequestMeta(req));
  }

  @Put('users/:id/roles')
  @RequirePermission('iam.users.manage')
  @ApiOperation({
    summary:
      'Assign non-finance roles to a user (finance posting roles require dual-admin request)',
  })
  updateUserRoles(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const dto = updateUserRolesRequestSchema.parse(body);
    return this.iamAdmin.updateUserRoles(auth, id, dto, extractRequestMeta(req));
  }

  @Get('permissions')
  @RequirePermission('iam.roles.view')
  @ApiOperation({ summary: 'List the full Tier 1 permission catalogue' })
  listPermissions() {
    return this.iamAdmin.listPermissions();
  }

  @Get('roles')
  @RequirePermission('iam.roles.view')
  @ApiOperation({ summary: 'List roles and their permission matrices in the current company' })
  listRoles(@CurrentUser() auth: AuthenticatedContext) {
    return this.iamAdmin.listRoles(auth);
  }

  @Put('roles/:id/permissions')
  @RequirePermission('iam.roles.manage')
  @ApiOperation({
    summary: 'Update a role permission matrix (enforces auditor & superadmin rules)',
  })
  updateRolePermissions(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const dto = updateRolePermissionsRequestSchema.parse(body);
    return this.iamAdmin.updateRolePermissions(auth, id, dto, extractRequestMeta(req));
  }

  @Get('users/:id/access')
  @RequirePermission('iam.access.view')
  @ApiOperation({ summary: 'View branch and project access scope for a user' })
  getUserAccess(@CurrentUser() auth: AuthenticatedContext, @Param('id') id: string) {
    return this.iamAdmin.getUserAccess(auth, id);
  }

  @Put('users/:id/access')
  @RequirePermission('iam.access.manage')
  @ApiOperation({ summary: 'Update branch and project access scope for a user' })
  updateUserAccess(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const dto = updateUserAccessRequestSchema.parse(body);
    return this.iamAdmin.updateUserAccess(auth, id, dto, extractRequestMeta(req));
  }

  @Get('role-assignment-requests')
  @RequirePermission('iam.role_requests.view')
  @ApiOperation({ summary: 'List dual-admin role assignment requests in the current company' })
  listRoleRequests(@CurrentUser() auth: AuthenticatedContext) {
    return this.iamAdmin.listRoleAssignmentRequests(auth);
  }

  @Post('role-assignment-requests')
  @RequirePermission('iam.role_requests.create')
  @ApiOperation({
    summary: 'Request granting a finance-posting role (requires second admin approval)',
  })
  createRoleRequest(
    @CurrentUser() auth: AuthenticatedContext,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const dto = createRoleAssignmentRequestSchema.parse(body);
    return this.iamAdmin.createRoleAssignmentRequest(auth, dto, extractRequestMeta(req));
  }

  @Post('role-assignment-requests/:id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('iam.role_requests.approve')
  @ApiOperation({ summary: 'Second-admin approval of a pending role assignment request' })
  approveRoleRequest(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const dto = reviewRoleAssignmentRequestSchema.parse(body ?? {});
    return this.iamAdmin.approveRoleAssignmentRequest(auth, id, dto, extractRequestMeta(req));
  }

  @Post('role-assignment-requests/:id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('iam.role_requests.reject')
  @ApiOperation({ summary: 'Second-admin rejection of a pending role assignment request' })
  rejectRoleRequest(
    @CurrentUser() auth: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const dto = reviewRoleAssignmentRequestSchema.parse(body ?? {});
    return this.iamAdmin.rejectRoleAssignmentRequest(auth, id, dto, extractRequestMeta(req));
  }

  @Get('audit-logs')
  @RequirePermission('iam.audit_logs.view')
  @Audited({ action: 'AUDIT_LOG_SEARCH', entityType: 'audit_log' })
  @ApiOperation({ summary: 'Search append-only audit logs (Internal Auditor only)' })
  searchAuditLogs(@CurrentUser() auth: AuthenticatedContext, @Query() query: unknown) {
    const parsed = auditLogQuerySchema.parse(query ?? {});
    return this.iamAdmin.searchAuditLogs(auth, parsed);
  }
}
