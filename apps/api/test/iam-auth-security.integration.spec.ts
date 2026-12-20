import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { seedCompanyIam } from '../prisma/seed';
import { type PrismaService } from '../src/common/database/prisma.service';
import { generateTotpCode } from '../src/common/security/totp.helper';
import { createTestApiApp, extractCookieHeader } from './iam-test-utils';
import { type StartedTestPostgres, startMigratedPostgres } from './pg-test-harness';

const TEST_PW = 'BuildoraSec@2026!';

describe('Auth security: session expiry, lockout, MFA, remote sign-out, and CSRF (integration)', () => {
  let pg: StartedTestPostgres;
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    pg = await startMigratedPostgres();
    const setup = await createTestApiApp(pg.connectionUri);
    app = setup.app;
    prisma = setup.prisma;

    await seedCompanyIam(prisma, {
      defaultPassword: TEST_PW,
      fastHashForTests: true,
    });
  });

  afterAll(async () => {
    await app?.close();
    await pg?.stop();
  });

  it('enforces idle (30 min) and absolute (12 hr) session expiry', async () => {
    const server = app.getHttpServer();

    // Non-MFA role (Supervisor) for direct session expiry testing
    const loginRes = await request(server)
      .post('/iam/auth/login')
      .send({ email: 'supervisor@buildora.local', password: TEST_PW })
      .expect(200);
    const cookie1 = extractCookieHeader(loginRes.headers['set-cookie']);

    const meRes = await request(server).get('/iam/auth/me').set('Cookie', cookie1).expect(200);
    const sessionId1 = (meRes.body as { sessionId: string }).sessionId;

    // Simulate 31 minutes of idle inactivity
    await prisma.session.update({
      where: { id: sessionId1 },
      data: { lastActivityAt: new Date(Date.now() - 31 * 60 * 1000) },
    });

    const idleRes = await request(server).get('/iam/auth/me').set('Cookie', cookie1).expect(401);
    expect((idleRes.body as { code: string }).code).toBe('SESSION_EXPIRED');

    // Second login to test 12-hour absolute timeout
    const loginRes2 = await request(server)
      .post('/iam/auth/login')
      .send({ email: 'supervisor@buildora.local', password: TEST_PW })
      .expect(200);
    const cookie2 = extractCookieHeader(loginRes2.headers['set-cookie']);
    const meRes2 = await request(server).get('/iam/auth/me').set('Cookie', cookie2).expect(200);
    const sessionId2 = (meRes2.body as { sessionId: string }).sessionId;

    await prisma.session.update({
      where: { id: sessionId2 },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const absRes = await request(server).get('/iam/auth/me').set('Cookie', cookie2).expect(401);
    expect((absRes.body as { code: string }).code).toBe('SESSION_EXPIRED');
  });

  it('enforces progressive lockout after 5 failed attempts and returns generic login errors', async () => {
    const server = app.getHttpServer();

    // Unknown email returns generic error
    const unknownRes = await request(server)
      .post('/iam/auth/login')
      .send({ email: 'nobody@buildora.local', password: 'WrongPassword1!' })
      .expect(401);
    expect(unknownRes.body).toMatchObject({
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid email or password',
    });

    // 5 failed password attempts trigger progressive lockout
    for (let i = 0; i < 5; i += 1) {
      const failRes = await request(server)
        .post('/iam/auth/login')
        .send({ email: 'store@buildora.local', password: 'WrongPassword1!' })
        .expect(401);
      expect(failRes.body).toMatchObject({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password',
      });
    }

    // Even with the CORRECT password, locked account is rejected with the same generic error
    const lockedRes = await request(server)
      .post('/iam/auth/login')
      .send({ email: 'store@buildora.local', password: TEST_PW })
      .expect(401);
    expect(lockedRes.body).toMatchObject({
      code: 'INVALID_CREDENTIALS',
      message: 'Invalid email or password',
    });

    // Once lockout expires, correct password succeeds and resets counter
    await prisma.user.update({
      where: { email: 'store@buildora.local' },
      data: { lockedUntil: new Date(Date.now() - 1000) },
    });

    await request(server)
      .post('/iam/auth/login')
      .send({ email: 'store@buildora.local', password: TEST_PW })
      .expect(200);

    const refreshed = await prisma.user.findUnique({ where: { email: 'store@buildora.local' } });
    expect(refreshed?.failedLoginAttempts).toBe(0);
    expect(refreshed?.lockedUntil).toBeNull();
  });

  it('enforces compulsory MFA on flagged roles and single-use recovery codes', async () => {
    const server = app.getHttpServer();

    // Finance Manager is flagged mfa_required = true
    const loginRes = await request(server)
      .post('/iam/auth/login')
      .send({ email: 'finance@buildora.local', password: TEST_PW })
      .expect(200);
    const cookie = extractCookieHeader(loginRes.headers['set-cookie']);
    expect(loginRes.body).toMatchObject({
      mfaRequired: true,
      mfaEnrolled: false,
      mfaVerified: false,
    });

    // Blocked from protected endpoints until MFA is enrolled & confirmed
    const blockedRes = await request(server)
      .get('/iam/auth/sessions')
      .set('Cookie', cookie)
      .expect(403);
    expect((blockedRes.body as { code: string }).code).toBe('MFA_ENROLLMENT_REQUIRED');

    // Enroll + confirm MFA
    const enrollRes = await request(server)
      .post('/iam/auth/mfa/enroll')
      .set('Cookie', cookie)
      .expect(200);
    const { manualEntryKey, qrCodeDataUrl } = enrollRes.body as {
      manualEntryKey: string;
      qrCodeDataUrl: string;
    };
    expect(qrCodeDataUrl).toContain('data:image/png;base64,');

    const confirmRes = await request(server)
      .post('/iam/auth/mfa/confirm')
      .set('Cookie', cookie)
      .send({ code: generateTotpCode(manualEntryKey) })
      .expect(200);
    const { recoveryCodes } = confirmRes.body as { recoveryCodes: string[] };
    expect(recoveryCodes).toHaveLength(8);

    // Now protected endpoints succeed
    await request(server).get('/iam/auth/sessions').set('Cookie', cookie).expect(200);

    // Subsequent login requires MFA verify before accessing protected endpoints
    const login2 = await request(server)
      .post('/iam/auth/login')
      .send({ email: 'finance@buildora.local', password: TEST_PW })
      .expect(200);
    const cookie2 = extractCookieHeader(login2.headers['set-cookie']);

    const needMfaRes = await request(server)
      .get('/iam/auth/sessions')
      .set('Cookie', cookie2)
      .expect(403);
    expect((needMfaRes.body as { code: string }).code).toBe('MFA_REQUIRED');

    // Verify using a single-use recovery code
    const verifyRes = await request(server)
      .post('/iam/auth/mfa/verify')
      .set('Cookie', cookie2)
      .send({ code: recoveryCodes[0] })
      .expect(200);
    expect(verifyRes.body).toMatchObject({ mfaVerified: true, usedRecoveryCode: true });

    await request(server).get('/iam/auth/sessions').set('Cookie', cookie2).expect(200);

    // Reusing the SAME recovery code on a third login MUST fail
    const login3 = await request(server)
      .post('/iam/auth/login')
      .send({ email: 'finance@buildora.local', password: TEST_PW })
      .expect(200);
    const cookie3 = extractCookieHeader(login3.headers['set-cookie']);

    await request(server)
      .post('/iam/auth/mfa/verify')
      .set('Cookie', cookie3)
      .send({ code: recoveryCodes[0] })
      .expect(401);
  });

  it('supports remote sign-out of other devices and blocks CSRF Origin mismatches', async () => {
    const server = app.getHttpServer();

    const dev1 = await request(server)
      .post('/iam/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'pm@buildora.local', password: TEST_PW })
      .expect(200);
    const cookie1 = extractCookieHeader(dev1.headers['set-cookie']);

    const dev2 = await request(server)
      .post('/iam/auth/login')
      .set('Origin', 'http://localhost:5173')
      .send({ email: 'pm@buildora.local', password: TEST_PW })
      .expect(200);
    const cookie2 = extractCookieHeader(dev2.headers['set-cookie']);

    // Cross-origin POST is rejected by CSRF Origin guard
    const csrfRes = await request(server)
      .post('/iam/auth/logout-others')
      .set('Origin', 'https://evil-attacker.example.com')
      .set('Cookie', cookie1)
      .expect(403);
    expect((csrfRes.body as { code: string }).code).toBe('CSRF_ORIGIN_MISMATCH');

    // Valid origin remotely signs out device 2 while keeping device 1 active
    const signOutRes = await request(server)
      .post('/iam/auth/logout-others')
      .set('Origin', 'http://localhost:5173')
      .set('Cookie', cookie1)
      .expect(200);
    expect((signOutRes.body as { revokedCount: number }).revokedCount).toBeGreaterThanOrEqual(1);

    await request(server).get('/iam/auth/me').set('Cookie', cookie1).expect(200);
    await request(server).get('/iam/auth/me').set('Cookie', cookie2).expect(401);
  });
});
