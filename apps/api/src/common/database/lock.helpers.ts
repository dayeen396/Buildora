import type { Prisma } from '@prisma/client';

const SAFE_SQL_IDENTIFIER = /^[a-z_][a-z0-9_]*$/;

export function assertSqlIdentifier(identifier: string, label: string): string {
  if (!SAFE_SQL_IDENTIFIER.test(identifier)) {
    throw new Error(`Unsafe SQL identifier for ${label}: "${identifier}"`);
  }
  return identifier;
}

/**
 * Deduplicates and sorts IDs in deterministic ascending order so concurrent transactions
 * always acquire PostgreSQL row locks in the same order, preventing circular deadlocks.
 */
export function sortIdsAscending(ids: readonly string[]): string[] {
  const unique = Array.from(new Set(ids));
  return unique.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export interface RawQueryExecutor {
  $queryRawUnsafe: Prisma.TransactionClient['$queryRawUnsafe'];
}

/**
 * Locks rows in `tableName` using `SELECT ... FOR UPDATE` ordered by `idColumn` ASC.
 * Returns the locked IDs in ascending order.
 */
export async function lockRowsForUpdate(
  tx: RawQueryExecutor,
  tableName: string,
  ids: readonly string[],
  idColumn = 'id',
): Promise<string[]> {
  assertSqlIdentifier(tableName, 'tableName');
  assertSqlIdentifier(idColumn, 'idColumn');

  const orderedIds = sortIdsAscending(ids);
  if (orderedIds.length === 0) {
    return [];
  }

  const sql = `SELECT "${idColumn}"::text AS id FROM "public"."${tableName}" WHERE "${idColumn}"::text = ANY($1::text[]) ORDER BY "${idColumn}" ASC FOR UPDATE`;
  const rows = await tx.$queryRawUnsafe<Array<{ id: string }>>(sql, orderedIds);
  return rows.map((row) => row.id);
}

export async function lockRowForUpdate(
  tx: RawQueryExecutor,
  tableName: string,
  id: string,
  idColumn = 'id',
): Promise<boolean> {
  const locked = await lockRowsForUpdate(tx, tableName, [id], idColumn);
  return locked.length === 1;
}
