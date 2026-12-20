import { describe, expect, it, vi } from 'vitest';

import { assertSqlIdentifier, lockRowsForUpdate, sortIdsAscending } from './lock.helpers';

describe('lock helpers', () => {
  it('sorts and deduplicates IDs in deterministic ascending order', () => {
    expect(sortIdsAscending(['c', 'a', 'b', 'a'])).toEqual(['a', 'b', 'c']);
  });

  it('rejects unsafe SQL identifiers', () => {
    expect(() => assertSqlIdentifier('accounts; DROP TABLE users', 'tableName')).toThrow();
    expect(assertSqlIdentifier('journal_entries', 'tableName')).toBe('journal_entries');
  });

  it('issues SELECT ... ORDER BY id ASC FOR UPDATE with sorted IDs', async () => {
    const $queryRawUnsafe = vi.fn().mockResolvedValue([{ id: '1' }, { id: '2' }]);
    const locked = await lockRowsForUpdate({ $queryRawUnsafe }, 'accounts', ['2', '1', '2']);

    expect(locked).toEqual(['1', '2']);
    expect($queryRawUnsafe).toHaveBeenCalledTimes(1);
    const [sql, params] = $queryRawUnsafe.mock.calls[0] as [string, string[]];
    expect(sql).toContain('ORDER BY "id" ASC FOR UPDATE');
    expect(params).toEqual(['1', '2']);
  });
});
