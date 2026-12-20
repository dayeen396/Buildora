import { ErrorType } from '@buildora/shared';
import type { ArgumentsHost } from '@nestjs/common';
import type { PinoLogger } from 'nestjs-pino';
import { describe, expect, it, vi } from 'vitest';

import { DomainError } from './domain.error';
import { GlobalExceptionFilter } from './global-exception.filter';

describe('GlobalExceptionFilter', () => {
  it('formats DomainError into { type, code, message, details, request_id }', () => {
    const logger = {
      setContext: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    } as unknown as PinoLogger;

    const filter = new GlobalExceptionFilter(logger);
    const json = vi.fn();
    const status = vi.fn().mockReturnValue({ json });
    const setHeader = vi.fn();

    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ id: 'req-123', headers: {} }),
        getResponse: () => ({ status, setHeader }),
      }),
    } as unknown as ArgumentsHost;

    filter.catch(
      new DomainError({
        type: ErrorType.DOMAIN_ERROR,
        code: 'PERIOD_CLOSED',
        message: 'Cannot post to a closed period',
        httpStatus: 422,
        details: { period: '2026-01' },
      }),
      host,
    );

    expect(setHeader).toHaveBeenCalledWith('x-request-id', 'req-123');
    expect(status).toHaveBeenCalledWith(422);
    expect(json).toHaveBeenCalledWith({
      type: ErrorType.DOMAIN_ERROR,
      code: 'PERIOD_CLOSED',
      message: 'Cannot post to a closed period',
      details: { period: '2026-01' },
      request_id: 'req-123',
    });
  });
});
