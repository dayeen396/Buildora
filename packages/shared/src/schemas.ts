import { z } from 'zod';

import { isValidBusinessDate } from './date.js';
import { ErrorType, HealthStatus } from './enums.js';

/**
 * Matches NUMERIC(19,2): up to 17 integer digits and up to 2 fractional digits.
 */
const MONEY_STRING_REGEX = /^-?\d{1,17}(?:\.\d{1,2})?$/;

/**
 * Matches NUMERIC(19,6): up to 13 integer digits and up to 6 fractional digits.
 */
const RATE_STRING_REGEX = /^-?\d{1,13}(?:\.\d{1,6})?$/;

export const moneyStringSchema = z
  .string()
  .trim()
  .regex(MONEY_STRING_REGEX, 'Must be a valid decimal money string with up to 2 decimal places');

export const nonNegativeMoneyStringSchema = moneyStringSchema.refine(
  (v) => !v.startsWith('-'),
  'Amount must be non-negative',
);

export const rateStringSchema = z
  .string()
  .trim()
  .regex(
    RATE_STRING_REGEX,
    'Must be a valid decimal rate/quantity string with up to 6 decimal places',
  );

export const businessDateSchema = z
  .string()
  .trim()
  .refine(isValidBusinessDate, 'Must be a valid calendar date in YYYY-MM-DD format');

export const apiErrorResponseSchema = z.object({
  type: z.nativeEnum(ErrorType),
  code: z.string(),
  message: z.string(),
  details: z.unknown().optional(),
  request_id: z.string(),
});

export type ApiErrorResponse = z.infer<typeof apiErrorResponseSchema>;

export const healthResponseSchema = z.object({
  status: z.nativeEnum(HealthStatus),
  timestamp: z.string(),
  businessDate: businessDateSchema,
  database: z.object({
    connected: z.boolean(),
    migrations: z.object({
      appliedCount: z.number().int().nonnegative(),
      latestMigration: z.string().nullable(),
      hasFailedMigrations: z.boolean(),
    }),
  }),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
