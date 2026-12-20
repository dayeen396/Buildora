import { type ApiErrorResponse, apiErrorResponseSchema, ErrorType } from '@buildora/shared';

const ERROR_CODE_MESSAGES: Record<string, string> = {
  VALIDATION_FAILED: 'Please review the highlighted fields and try again.',
  INVALID_CREDENTIALS: 'Invalid email or password.',
  SESSION_EXPIRED: 'Your session has expired. Please sign in again.',
  MFA_REQUIRED: 'Please complete multi-factor authentication to continue.',
  MFA_ENROLLMENT_REQUIRED: 'Your role requires setting up MFA before continuing.',
  INVALID_MFA_CODE: 'Invalid verification or recovery code.',
  PERMISSION_DENIED: 'You do not have permission to perform this action.',
  DUAL_ADMIN_APPROVAL_REQUIRED:
    'Granting a finance posting role requires approval from a second administrator.',
  SELF_APPROVAL_FORBIDDEN: 'A second administrator must approve this request.',
  SUPER_ADMIN_FINANCE_FORBIDDEN:
    'Super Administrator cannot hold approve, post, or reverse permissions on money documents.',
  AUDITOR_READ_ONLY: 'Internal Auditor is strictly read-only everywhere.',
  AUDIT_LOG_AUDITOR_ONLY: 'Audit log access is restricted to Internal Auditor.',
  RATE_LIMITED: 'Too many attempts. Please wait a moment and try again.',
  CSRF_ORIGIN_MISMATCH: 'Request blocked due to an invalid origin.',
  PERIOD_CLOSED: 'This accounting period is closed. Choose an open period.',
  APPEND_ONLY: 'Posted records cannot be modified or deleted. Create a reversal instead.',
  INSUFFICIENT_STOCK: 'Insufficient stock available for this issue.',
  UNAUTHORIZED: 'Please sign in to continue.',
  FORBIDDEN: 'You do not have permission to perform this action.',
  INTERNAL_SERVER_ERROR: 'A server error occurred. Please retry or contact support.',
  NETWORK_ERROR: 'Unable to reach the server. Check your connection and try again.',
};

export class ApiClientError extends Error {
  readonly status: number;
  readonly type: ErrorType;
  readonly code: string;
  readonly details: unknown;
  readonly requestId: string;
  readonly userMessage: string;

  constructor(params: {
    status: number;
    type: ErrorType;
    code: string;
    message: string;
    details?: unknown;
    requestId: string;
  }) {
    super(params.message);
    this.name = 'ApiClientError';
    this.status = params.status;
    this.type = params.type;
    this.code = params.code;
    this.details = params.details;
    this.requestId = params.requestId;
    this.userMessage = mapErrorCodeToMessage(params.code, params.message);
  }
}

export function mapErrorCodeToMessage(code: string, fallback: string): string {
  return ERROR_CODE_MESSAGES[code] ?? fallback;
}

export interface ApiRequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
}

const DEFAULT_BASE_URL = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '/api';

export function createApiClient(baseUrl: string = DEFAULT_BASE_URL) {
  const normalizedBase = baseUrl.replace(/\/+$/, '');

  async function request<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
    const { body, headers, ...rest } = options;
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const url = `${normalizedBase}${normalizedPath}`;

    const requestId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `req-${Date.now()}`;

    const mergedHeaders = new Headers(headers);
    mergedHeaders.set('Accept', 'application/json');
    mergedHeaders.set('X-Request-Id', requestId);
    if (body !== undefined) {
      mergedHeaders.set('Content-Type', 'application/json');
    }

    let response: Response;
    try {
      response = await fetch(url, {
        ...rest,
        credentials: 'include',
        headers: mergedHeaders,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (networkErr) {
      throw new ApiClientError({
        status: 0,
        type: ErrorType.INTERNAL_ERROR,
        code: 'NETWORK_ERROR',
        message: networkErr instanceof Error ? networkErr.message : 'Network request failed',
        requestId,
      });
    }

    const rawText = await response.text();
    let payload: unknown = null;
    if (rawText.length > 0) {
      try {
        payload = JSON.parse(rawText);
      } catch {
        payload = rawText;
      }
    }

    if (!response.ok) {
      const parsedError = apiErrorResponseSchema.safeParse(payload);
      if (parsedError.success) {
        const err: ApiErrorResponse = parsedError.data;
        throw new ApiClientError({
          status: response.status,
          type: err.type,
          code: err.code,
          message: err.message,
          details: err.details,
          requestId: err.request_id,
        });
      }

      throw new ApiClientError({
        status: response.status,
        type: response.status >= 500 ? ErrorType.INTERNAL_ERROR : ErrorType.DOMAIN_ERROR,
        code: `HTTP_${response.status}`,
        message: response.statusText || 'Request failed',
        details: payload,
        requestId: response.headers.get('x-request-id') ?? requestId,
      });
    }

    return payload as T;
  }

  return {
    get: <T>(path: string, options?: ApiRequestOptions) =>
      request<T>(path, { ...options, method: 'GET' }),
    post: <T>(path: string, body?: unknown, options?: ApiRequestOptions) =>
      request<T>(path, { ...options, method: 'POST', body }),
    put: <T>(path: string, body?: unknown, options?: ApiRequestOptions) =>
      request<T>(path, { ...options, method: 'PUT', body }),
    patch: <T>(path: string, body?: unknown, options?: ApiRequestOptions) =>
      request<T>(path, { ...options, method: 'PATCH', body }),
    delete: <T>(path: string, options?: ApiRequestOptions) =>
      request<T>(path, { ...options, method: 'DELETE' }),
  };
}

export const apiClient = createApiClient();
