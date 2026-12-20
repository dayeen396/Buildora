import { Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';

import type { UserAccessScope } from '../auth/auth-context.types';
import { AppConfigService } from '../config/app-config.service';
import { type DbRetryOptions, withDbRetry } from './retry.helper';
import { createScopedClient, type ScopedPrismaClient } from './scoped-prisma.extension';

export type DbTransactionClient = Prisma.TransactionClient;

export interface RunInTransactionOptions {
  /**
   * If a caller already opened a transaction, pass it here so nested service calls
   * compose cleanly inside a single atomic database transaction.
   */
  tx?: DbTransactionClient;
  isolationLevel?: Prisma.TransactionIsolationLevel;
  maxWait?: number;
  timeout?: number;
  retry?: DbRetryOptions;
}

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(config: AppConfigService) {
    super({
      datasources: {
        db: {
          url: config.databaseUrl,
        },
      },
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /**
   * Returns a tenant/project/branch-scoped Prisma client extension for the given user scope.
   */
  forScope(scope: UserAccessScope): ScopedPrismaClient {
    return createScopedClient(this, scope);
  }

  /**
   * Executes `fn` inside a single PostgreSQL transaction where `tx` automatically enforces
   * company, branch, and project scoping on every query.
   */
  async runInScopedTransaction<T>(
    scope: UserAccessScope,
    fn: (tx: DbTransactionClient) => Promise<T>,
    options: RunInTransactionOptions = {},
  ): Promise<T> {
    if (options.tx) {
      return fn(options.tx);
    }

    const scoped = this.forScope(scope);
    return withDbRetry(
      () =>
        scoped.$transaction((tx) => fn(tx as unknown as DbTransactionClient), {
          isolationLevel: options.isolationLevel ?? Prisma.TransactionIsolationLevel.ReadCommitted,
          maxWait: options.maxWait ?? 5_000,
          timeout: options.timeout ?? 15_000,
        }),
      options.retry,
    );
  }

  /**
   * Executes `fn` inside a single PostgreSQL transaction, passing `tx` down.
   * Automatically retries top-level transactions on deadlock (40P01) or serialization (40001) failures.
   */
  async runInTransaction<T>(
    fn: (tx: DbTransactionClient) => Promise<T>,
    options: RunInTransactionOptions = {},
  ): Promise<T> {
    if (options.tx) {
      return fn(options.tx);
    }

    return withDbRetry(
      () =>
        this.$transaction((tx) => fn(tx), {
          isolationLevel: options.isolationLevel ?? Prisma.TransactionIsolationLevel.ReadCommitted,
          maxWait: options.maxWait ?? 5_000,
          timeout: options.timeout ?? 15_000,
        }),
      options.retry,
    );
  }
}
