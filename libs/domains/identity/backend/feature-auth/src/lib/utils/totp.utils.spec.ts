import {
  createTotpSecret,
  generateTotpCode,
  getTotpTimeStep,
  matchTotpCodeStep,
  verifyTotpCode,
  buildTotpOtpauthUrl,
} from './totp.utils';

describe('totp.utils', () => {
  it('generates a verifiable TOTP code for a secret', async () => {
    const secret = createTotpSecret();
    const code = generateTotpCode(secret);

    expect(code).toMatch(/^[0-9]{6}$/);
    await expect(verifyTotpCode(code, secret)).resolves.toBe(true);
  });

  it('rejects invalid codes', async () => {
    const secret = createTotpSecret();

    await expect(verifyTotpCode('000000', secret)).resolves.toBe(false);
    await expect(verifyTotpCode('abcdef', secret)).resolves.toBe(false);
  });

  it('returns the matching time step within the ±1 window', () => {
    const secret = createTotpSecret();
    const now = Date.UTC(2026, 11, 5, 12, 0, 15);
    const step = getTotpTimeStep(now);

    expect(matchTotpCodeStep(generateTotpCode(secret, now), secret, now)).toBe(step);
    expect(matchTotpCodeStep(generateTotpCode(secret, now - 30_000), secret, now)).toBe(step - 1);
    expect(matchTotpCodeStep(generateTotpCode(secret, now + 30_000), secret, now)).toBe(step + 1);
    expect(matchTotpCodeStep(generateTotpCode(secret, now - 90_000), secret, now)).toBeNull();
    expect(matchTotpCodeStep('12345', secret, now)).toBeNull();
  });

  it('builds an otpauth URL', () => {
    const url = buildTotpOtpauthUrl('ABCDEFGHIJKLMNOP', 'user@example.com', 'Forepath');

    expect(url).toContain('otpauth://totp/');
    expect(url).toContain('secret=ABCDEFGHIJKLMNOP');
    expect(url).toContain('issuer=Forepath');
  });
});
