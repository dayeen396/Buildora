import { type HealthResponse, HealthStatus, todayInBusinessTz } from '@buildora/shared';
import { Injectable } from '@nestjs/common';

import { AppConfigService } from '../../common/config/app-config.service';
import { PrismaService } from '../../common/database/prisma.service';

interface MigrationSummaryRow {
  applied_count: string;
  latest_migration: string | null;
  failed_count: string;
}

@Injectable()
export class HealthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
  ) {}

  async check(): Promise<HealthResponse> {
    const timestamp = new Date().toISOString();
    const businessDate = todayInBusinessTz(this.config.appTimezone);

    try {
      await this.prisma.$queryRaw`SELECT 1`;

      const rows = await this.prisma.$queryRaw<MigrationSummaryRow[]>`
        SELECT
          COUNT(*) FILTER (WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL)::text AS applied_count,
          (
            SELECT migration_name
            FROM public._prisma_migrations
            WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
            ORDER BY finished_at DESC, migration_name DESC
            LIMIT 1
          ) AS latest_migration,
          COUNT(*) FILTER (WHERE finished_at IS NULL AND rolled_back_at IS NULL)::text AS failed_count
        FROM public._prisma_migrations
      `;

      const summary = rows[0];
      const appliedCount = Number(summary?.applied_count ?? 0);
      const failedCount = Number(summary?.failed_count ?? 0);
      const hasFailedMigrations = failedCount > 0;
      const latestMigration = summary?.latest_migration ?? null;

      return {
        status: hasFailedMigrations || appliedCount === 0 ? HealthStatus.DEGRADED : HealthStatus.OK,
        timestamp,
        businessDate,
        database: {
          connected: true,
          migrations: {
            appliedCount,
            latestMigration,
            hasFailedMigrations,
          },
        },
      };
    } catch {
      return {
        status: HealthStatus.ERROR,
        timestamp,
        businessDate,
        database: {
          connected: false,
          migrations: {
            appliedCount: 0,
            latestMigration: null,
            hasFailedMigrations: false,
          },
        },
      };
    }
  }
}
