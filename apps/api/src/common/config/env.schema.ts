import { DEFAULT_BUSINESS_TIMEZONE } from '@buildora/shared';
import { z } from 'zod';

const DEFAULT_DEV_DATABASE_URL =
  'postgresql://postgres:postgres@localhost:5432/buildora?schema=public';

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    APP_TIMEZONE: z.string().min(1).default(DEFAULT_BUSINESS_TIMEZONE),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    DATABASE_URL: z.string().url().optional(),
    CORS_ORIGIN: z.string().default('http://localhost:5173'),
    S3_ENDPOINT: z.string().url().optional(),
    S3_REGION: z.string().optional(),
    S3_BUCKET: z.string().optional(),
    S3_ACCESS_KEY: z.string().optional(),
    S3_SECRET_KEY: z.string().optional(),
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z.coerce.number().int().positive().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production' && !data.DATABASE_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['DATABASE_URL'],
        message: 'DATABASE_URL is strictly required in production',
      });
    }
  })
  .transform((data) => ({
    ...data,
    DATABASE_URL: data.DATABASE_URL ?? DEFAULT_DEV_DATABASE_URL,
  }));

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(rawEnv: NodeJS.ProcessEnv = process.env): AppEnv {
  // Strip empty strings from .env files so Zod defaults and optional checks apply cleanly
  const sanitized: Record<string, string | undefined> = {};
  for (const [key, value] of Object.entries(rawEnv)) {
    sanitized[key] = value === '' ? undefined : value;
  }

  const parsed = envSchema.safeParse(sanitized);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return parsed.data;
}
