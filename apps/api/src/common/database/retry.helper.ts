/**
 * PostgreSQL SQLSTATE codes that are safe to retry when a transaction fails:
 * - 40001: serialization_failure
 * - 40P01: deadlock_detected
 * Prisma P2034: Transaction failed due to a write conflict or a deadlock.
 */
const RETRYABLE_PG_CODES = new Set(['40001', '40P01']);
const RETRYABLE_PRISMA_CODES = new Set(['P2034']);

export interface DbRetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
}

function extractErrorCodes(error: unknown): string[] {
  const codes: string[] = [];
  const visited = new Set<unknown>();
  let current: unknown = error;

  while (current && typeof current === 'object' && !visited.has(current)) {
    visited.add(current);
    const obj = current as Record<string, unknown>;

    if (typeof obj['code'] === 'string') {
      codes.push(obj['code']);
    }

    const meta = obj['meta'];
    if (meta && typeof meta === 'object') {
      const metaObj = meta as Record<string, unknown>;
      if (typeof metaObj['code'] === 'string') {
        codes.push(metaObj['code']);
      }
    }

    current = obj['cause'];
  }

  return codes;
}

export function isRetryableDbError(error: unknown): boolean {
  const codes = extractErrorCodes(error);
  return codes.some((code) => RETRYABLE_PG_CODES.has(code) || RETRYABLE_PRISMA_CODES.has(code));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Retries a transactional database operation on PostgreSQL deadlock (40P01)
 * or serialization failure (40001) up to `maxAttempts` (default: 3).
 */
export async function withDbRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: DbRetryOptions = {},
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelayMs = options.baseDelayMs ?? 25;

  if (maxAttempts < 1) {
    throw new Error('maxAttempts must be at least 1');
  }

  let attempt = 0;
  while (attempt < maxAttempts) {
    attempt += 1;
    try {
      return await operation(attempt);
    } catch (error) {
      if (!isRetryableDbError(error) || attempt >= maxAttempts) {
        throw error;
      }
      const jitter = Math.floor(Math.random() * baseDelayMs);
      const delayMs = baseDelayMs * 2 ** (attempt - 1) + jitter;
      await sleep(delayMs);
    }
  }

  throw new Error('Retry loop exited unexpectedly');
}
