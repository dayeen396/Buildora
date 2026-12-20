import { ErrorType } from '@buildora/shared';
import { Prisma, type PrismaClient } from '@prisma/client';

import type { UserAccessScope } from '../auth/auth-context.types';
import { DomainError } from '../errors/domain.error';

/**
 * Models carrying a `companyId` column that MUST be isolated per tenant/company.
 * Extend this set whenever a new company-scoped Prisma model is added in later prompts.
 */
export const COMPANY_SCOPED_MODELS = new Set<string>([
  'User',
  'Role',
  'UserProjectAccess',
  'UserBranchAccess',
  'Session',
  'AuditLog',
  'RoleAssignmentRequest',
]);

/**
 * Models carrying a `projectId` column that MUST be filtered by `scope.projectIds`
 * whenever `scope.allProjects` is false.
 */
export const PROJECT_SCOPED_MODELS = new Set<string>(['UserProjectAccess']);

/**
 * Models carrying a `branchId` column that MUST be filtered by `scope.branchIds`
 * whenever `scope.allBranches` is false.
 */
export const BRANCH_SCOPED_MODELS = new Set<string>(['UserBranchAccess']);

const READ_MANY_OPS = new Set([
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
]);

const WRITE_MANY_OPS = new Set(['updateMany', 'deleteMany']);

export function buildScopeFilter(
  model: string,
  scope: UserAccessScope,
): Record<string, unknown> | null {
  const filters: Record<string, unknown>[] = [];

  if (COMPANY_SCOPED_MODELS.has(model)) {
    filters.push({ companyId: scope.companyId });
  }

  if (PROJECT_SCOPED_MODELS.has(model) && !scope.allProjects) {
    filters.push({ projectId: { in: scope.projectIds } });
  }

  if (BRANCH_SCOPED_MODELS.has(model) && !scope.allBranches) {
    filters.push({ branchId: { in: scope.branchIds } });
  }

  if (filters.length === 0) return null;
  if (filters.length === 1) return filters[0]!;
  return { AND: filters };
}

function mergeWhere(
  existingWhere: Record<string, unknown> | undefined,
  scopeFilter: Record<string, unknown>,
): Record<string, unknown> {
  if (!existingWhere || Object.keys(existingWhere).length === 0) {
    return scopeFilter;
  }
  return { AND: [existingWhere, scopeFilter] };
}

function enforceCreateDataScope(
  model: string,
  data: Record<string, unknown>,
  scope: UserAccessScope,
): Record<string, unknown> {
  const result = { ...data };

  if (COMPANY_SCOPED_MODELS.has(model)) {
    if (result['companyId'] !== undefined && result['companyId'] !== scope.companyId) {
      throw new DomainError({
        type: ErrorType.FORBIDDEN,
        code: 'CROSS_COMPANY_WRITE_FORBIDDEN',
        message: 'Cannot create records for another company',
        httpStatus: 403,
      });
    }
    result['companyId'] = scope.companyId;
  }

  if (PROJECT_SCOPED_MODELS.has(model) && !scope.allProjects) {
    const projectId = result['projectId'];
    if (typeof projectId === 'string' && !scope.projectIds.includes(projectId)) {
      throw new DomainError({
        type: ErrorType.FORBIDDEN,
        code: 'PROJECT_SCOPE_FORBIDDEN',
        message: 'You do not have access to the specified project',
        httpStatus: 403,
      });
    }
  }

  if (BRANCH_SCOPED_MODELS.has(model) && !scope.allBranches) {
    const branchId = result['branchId'];
    if (typeof branchId === 'string' && !scope.branchIds.includes(branchId)) {
      throw new DomainError({
        type: ErrorType.FORBIDDEN,
        code: 'BRANCH_SCOPE_FORBIDDEN',
        message: 'You do not have access to the specified branch',
        httpStatus: 403,
      });
    }
  }

  return result;
}

/**
 * Base Repository Prisma Client Extension.
 * Automatically adds `company_id`, `project_id`, and `branch_id` scoping to every query
 * so cross-company or out-of-scope access is structurally impossible.
 */
export function createScopedPrismaExtension(scope: UserAccessScope) {
  return Prisma.defineExtension({
    name: 'buildora-tenant-scope',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const execute = query as (a: unknown) => Promise<unknown>;
          const scopeFilter = buildScopeFilter(model, scope);
          if (!scopeFilter) {
            return execute(args);
          }

          const mutableArgs = { ...((args ?? {}) as Record<string, unknown>) };

          if (READ_MANY_OPS.has(operation) || WRITE_MANY_OPS.has(operation)) {
            mutableArgs['where'] = mergeWhere(
              mutableArgs['where'] as Record<string, unknown> | undefined,
              scopeFilter,
            );
            return execute(mutableArgs);
          }

          if (operation === 'findUnique' || operation === 'findUniqueOrThrow') {
            mutableArgs['where'] = {
              ...(mutableArgs['where'] as Record<string, unknown> | undefined),
              ...scopeFilter,
            };
            return execute(mutableArgs);
          }

          if (operation === 'update' || operation === 'delete') {
            mutableArgs['where'] = {
              ...(mutableArgs['where'] as Record<string, unknown> | undefined),
              ...scopeFilter,
            };
            return execute(mutableArgs);
          }

          if (operation === 'create') {
            const data = (mutableArgs['data'] ?? {}) as Record<string, unknown>;
            mutableArgs['data'] = enforceCreateDataScope(model, data, scope);
            return execute(mutableArgs);
          }

          if (operation === 'createMany' || operation === 'createManyAndReturn') {
            const rawData = mutableArgs['data'];
            if (Array.isArray(rawData)) {
              mutableArgs['data'] = rawData.map((row) =>
                enforceCreateDataScope(model, row as Record<string, unknown>, scope),
              );
            } else if (rawData && typeof rawData === 'object') {
              mutableArgs['data'] = enforceCreateDataScope(
                model,
                rawData as Record<string, unknown>,
                scope,
              );
            }
            return execute(mutableArgs);
          }

          return execute(mutableArgs);
        },
      },
    },
  });
}

export type ScopedPrismaClient = ReturnType<typeof createScopedClient>;

export function createScopedClient(
  client: PrismaClient | Prisma.TransactionClient,
  scope: UserAccessScope,
) {
  return (client as PrismaClient).$extends(createScopedPrismaExtension(scope));
}
