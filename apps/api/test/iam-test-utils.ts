import { type INestApplication, type Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { AppConfigService } from '../src/common/config/app-config.service';
import { PrismaService } from '../src/common/database/prisma.service';
import { generateTotpCode } from '../src/common/security/totp.helper';

export async function createTestApiApp(
  databaseUrl: string,
  options: {
    extraControllers?: Type<unknown>[];
    envOverrides?: Record<string, string>;
  } = {},
): Promise<{ app: INestApplication; prisma: PrismaService }> {
  const builder = Test.createTestingModule({
    imports: [AppModule],
    controllers: options.extraControllers ?? [],
  })
    .overrideProvider(AppConfigService)
    .useValue(
      new AppConfigService({
        ...process.env,
        NODE_ENV: 'test',
        DATABASE_URL: databaseUrl,
        APP_TIMEZONE: 'Asia/Dhaka',
        LOG_LEVEL: 'silent',
        CORS_ORIGIN: 'http://localhost:5173',
        COOKIE_SECURE: 'false',
        AUTH_RATE_LIMIT_MAX: '500',
        AUTH_RATE_LIMIT_WINDOW_SECONDS: '60',
        ...options.envOverrides,
      }),
    );

  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication();
  app.use(cookieParser());
  await app.init();

  const prisma = app.get(PrismaService);
  return { app, prisma };
}

export function extractCookieHeader(setCookieHeader: string | string[] | undefined): string {
  if (!setCookieHeader) return '';
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  return list.map((c) => c.split(';')[0]).join('; ');
}

export async function loginAndCompleteMfa(
  app: INestApplication,
  email: string,
  password: string,
): Promise<{
  cookie: string;
  body: {
    user: { id: string; companyId: string; email: string; permissions: string[] };
    mfaRequired: boolean;
    mfaEnrolled: boolean;
    mfaVerified: boolean;
  };
  recoveryCodes?: string[];
  totpSecret?: string;
}> {
  const server = app.getHttpServer();
  const loginRes = await request(server)
    .post('/iam/auth/login')
    .send({ email, password })
    .expect(200);

  const cookie = extractCookieHeader(loginRes.headers['set-cookie']);
  const loginBody = loginRes.body as {
    user: { id: string; companyId: string; email: string; permissions: string[] };
    mfaRequired: boolean;
    mfaEnrolled: boolean;
    mfaVerified: boolean;
  };

  if (loginBody.mfaRequired && !loginBody.mfaEnrolled) {
    const enrollRes = await request(server)
      .post('/iam/auth/mfa/enroll')
      .set('Cookie', cookie)
      .expect(200);

    const secret = (enrollRes.body as { manualEntryKey: string }).manualEntryKey;
    const totp = generateTotpCode(secret);

    const confirmRes = await request(server)
      .post('/iam/auth/mfa/confirm')
      .set('Cookie', cookie)
      .send({ code: totp })
      .expect(200);

    const meRes = await request(server).get('/iam/auth/me').set('Cookie', cookie).expect(200);
    return {
      cookie,
      body: meRes.body,
      recoveryCodes: (confirmRes.body as { recoveryCodes: string[] }).recoveryCodes,
      totpSecret: secret,
    };
  }

  return { cookie, body: loginBody };
}
