import { ErrorType } from '@buildora/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError, createApiClient, mapErrorCodeToMessage } from './api-client';

describe('apiClient', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('maps structured API error responses into ApiClientError with friendly userMessage', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          type: ErrorType.DOMAIN_ERROR,
          code: 'PERIOD_CLOSED',
          message: 'Period 2026-01 is closed',
          details: { period: '2026-01' },
          request_id: 'req-abc',
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const client = createApiClient('http://localhost:3000');

    await expect(client.get('/journals')).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 422,
      code: 'PERIOD_CLOSED',
      requestId: 'req-abc',
      userMessage: mapErrorCodeToMessage('PERIOD_CLOSED', ''),
    });
  });

  it('wraps network failures in ApiClientError with NETWORK_ERROR code', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const client = createApiClient('http://localhost:3000');

    try {
      await client.get('/healthz');
      expect.unreachable('Should have thrown ApiClientError');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiClientError);
      expect((err as ApiClientError).code).toBe('NETWORK_ERROR');
    }
  });
});
