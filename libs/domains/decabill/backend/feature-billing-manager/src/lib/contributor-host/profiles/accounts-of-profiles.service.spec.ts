import { CustomerTrustLevel } from '@decabill/profiles-api';

import { AccountsOfProfilesService } from './accounts-of-profiles.service';
import { pointsOf, subjectOf } from './testing/records.testing';

describe('AccountsOfProfilesService', () => {
  const repository = { findByUserId: jest.fn() };
  const service = new AccountsOfProfilesService(repository as never);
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

  beforeEach(() => jest.resetAllMocks());

  it('has nothing to say about suppliers, who have no account', async () => {
    await expect(service.listTrustFactors(subjectOf('supplier'))).resolves.toEqual([]);
    expect(repository.findByUserId).not.toHaveBeenCalled();
  });

  it('rewards a confirmed account with a second factor', async () => {
    repository.findByUserId.mockResolvedValue(base);

    expect(pointsOf(await service.listTrustFactors(subjectOf('customer')))).toEqual({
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

    const factors = await service.listTrustFactors(subjectOf('customer'));

    expect(pointsOf(factors)).toEqual({
      account_locked: -50,
      account_email_confirmed: 5,
      account_failed_sign_ins: -15,
    });
    expect(factors.find((factor) => factor.id === 'account_locked')?.capLevel).toBe(CustomerTrustLevel.RED);
  });

  it('penalises an email left unconfirmed past the grace period (not for SSO accounts)', async () => {
    repository.findByUserId.mockResolvedValue({ ...base, emailConfirmedAt: null, twoFactorEnabled: false });
    expect(pointsOf(await service.listTrustFactors(subjectOf('customer')))).toEqual({ account_email_unconfirmed: -10 });

    repository.findByUserId.mockResolvedValue({
      ...base,
      emailConfirmedAt: null,
      twoFactorEnabled: false,
      externalProvider: 'oidc',
    });
    expect(await service.listTrustFactors(subjectOf('customer'))).toEqual([]);

    repository.findByUserId.mockResolvedValue({
      ...base,
      emailConfirmedAt: null,
      twoFactorEnabled: false,
      createdAt: new Date(),
    });
    expect(await service.listTrustFactors(subjectOf('customer'))).toEqual([]);
  });

  it('returns nothing for accounts of other tenants', async () => {
    repository.findByUserId.mockResolvedValue(null);
    await expect(service.listTrustFactors(subjectOf('employee'))).resolves.toEqual([]);
  });
});
