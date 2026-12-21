import { AccountSecurityTrustScoreProvider } from './account-security-trust-score.provider';
import { CustomerTrustLevel } from './trust-score.types';

describe('AccountSecurityTrustScoreProvider', () => {
  const repository = { findByUserId: jest.fn() };
  const provider = new AccountSecurityTrustScoreProvider(repository as never);
  const base = {
    userId: 'user-1',
    email: 'a@example.com',
    role: 'user',
    createdAt: new Date(Date.now() - 30 * 86_400_000),
    emailConfirmedAt: new Date(),
    lockedAt: null,
    externalProvider: null,
    totpEnabled: false,
    emailTwoFactorEnabled: false,
    webauthnCredentialCount: 0,
    twoFactorEnabled: true,
    activeSessionCount: 1,
    lastActivityAt: null,
    failedSignInCount: 0,
    failedSignInThreshold: 5,
    signInBlockedUntil: null,
  };
  const ids = (factors: Array<{ id: string; points: number }>) =>
    Object.fromEntries(factors.map((factor) => [factor.id, factor.points]));

  beforeEach(() => jest.resetAllMocks());

  it('applies to customers and employees only', () => {
    expect(provider.kinds).toEqual(['customer', 'employee']);
  });

  it('rewards a confirmed account with a second factor', async () => {
    repository.findByUserId.mockResolvedValue(base);

    expect(ids(await provider.evaluate('user-1'))).toEqual({
      account_two_factor_enabled: 10,
      account_email_confirmed: 5,
    });
  });

  it('caps a locked account at red and flags repeated failed sign-ins', async () => {
    repository.findByUserId.mockResolvedValue({
      ...base,
      lockedAt: new Date(),
      twoFactorEnabled: false,
      failedSignInCount: 6,
    });

    const factors = await provider.evaluate('user-1', { kind: 'customer', profileId: 'p', userId: 'user-1' });

    expect(ids(factors)).toEqual({ account_locked: -50, account_email_confirmed: 5, account_failed_sign_ins: -15 });
    expect(factors.find((factor) => factor.id === 'account_locked')?.capLevel).toBe(CustomerTrustLevel.RED);
  });

  it('penalises an email left unconfirmed past the grace period (not for SSO accounts)', async () => {
    repository.findByUserId.mockResolvedValue({ ...base, emailConfirmedAt: null, twoFactorEnabled: false });
    expect(ids(await provider.evaluate('user-1'))).toEqual({ account_email_unconfirmed: -10 });

    repository.findByUserId.mockResolvedValue({
      ...base,
      emailConfirmedAt: null,
      twoFactorEnabled: false,
      externalProvider: 'oidc',
    });
    expect(await provider.evaluate('user-1')).toEqual([]);

    repository.findByUserId.mockResolvedValue({
      ...base,
      emailConfirmedAt: null,
      twoFactorEnabled: false,
      createdAt: new Date(),
    });
    expect(await provider.evaluate('user-1')).toEqual([]);
  });

  it('returns nothing for suppliers or accounts outside the tenant', async () => {
    expect(await provider.evaluate('sup-1', { kind: 'supplier', profileId: 'sup-1', userId: null })).toEqual([]);
    repository.findByUserId.mockResolvedValue(null);
    expect(await provider.evaluate('user-x')).toEqual([]);
  });
});
