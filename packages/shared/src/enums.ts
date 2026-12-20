export const ErrorType = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  DOMAIN_ERROR: 'DOMAIN_ERROR',
  CONFLICT_ERROR: 'CONFLICT_ERROR',
  NOT_FOUND: 'NOT_FOUND',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;

export type ErrorType = (typeof ErrorType)[keyof typeof ErrorType];

export const HealthStatus = {
  OK: 'ok',
  DEGRADED: 'degraded',
  ERROR: 'error',
} as const;

export type HealthStatus = (typeof HealthStatus)[keyof typeof HealthStatus];
