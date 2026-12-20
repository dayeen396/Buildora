import { describe, expect, it } from 'vitest';

import {
  buildOtpAuthUrl,
  decryptSecret,
  encryptSecret,
  generateRecoveryCodes,
  generateTotpCode,
  generateTotpSecret,
  hashRecoveryCode,
  verifyTotpCode,
} from './totp.helper';

describe('TOTP & MFA crypto helpers', () => {
  it('generates and verifies RFC 6238 TOTP codes across +/-1 step window', () => {
    const secret = generateTotpSecret();
    const now = 1_700_000_000_000;
    const code = generateTotpCode(secret, now);

    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code, now)).toBe(true);
    expect(verifyTotpCode(secret, code, now + 30_000, 1)).toBe(true);
    expect(verifyTotpCode(secret, code, now + 90_000, 1)).toBe(false);
    expect(verifyTotpCode(secret, 'abcdef', now)).toBe(false);
  });

  it('encrypts and decrypts MFA secrets with AES-256-GCM', () => {
    const key = 'test-mfa-encryption-key-with-sufficient-entropy-1234';
    const secret = generateTotpSecret();
    const encrypted = encryptSecret(secret, key);

    expect(encrypted).not.toContain(secret);
    expect(decryptSecret(encrypted, key)).toBe(secret);
  });

  it('builds otpauth URLs and hashes single-use recovery codes deterministically', () => {
    const secret = generateTotpSecret();
    const url = buildOtpAuthUrl({
      issuer: 'Buildora ERP',
      accountName: 'finance@buildora.local',
      secretBase32: secret,
    });
    expect(url).toContain('otpauth://totp/');
    expect(url).toContain(`secret=${secret}`);

    const codes = generateRecoveryCodes(8);
    expect(codes).toHaveLength(8);
    expect(hashRecoveryCode(codes[0]!)).toBe(hashRecoveryCode(codes[0]!.toLowerCase()));
  });
});
