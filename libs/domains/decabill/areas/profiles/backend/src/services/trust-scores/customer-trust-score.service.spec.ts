import { CustomerTrustLevel, CustomerType, TrustFactorSource } from '@decabill/profiles-api';
import { VatIdValidationStatus } from '@decabill/tax-currency-api';

import { CustomerTrustScoreService } from './customer-trust-score.service';

describe('CustomerTrustScoreService', () => {
  const profiles = { getById: jest.fn(), findByUserId: jest.fn(), saveTrustScoreSnapshot: jest.fn() };
  const contributions = { listTrustFactors: jest.fn() };
  const events = { publish: jest.fn() };
  const service = new CustomerTrustScoreService(profiles as never, contributions as never, events as never);
  const complete = {
    id: 'p1',
    userId: 'u1',
    firstName: 'Ada',
    lastName: 'Lovelace',
    email: 'ada@example.com',
    addressLine1: 'Main St 1',
    postalCode: '10115',
    city: 'Berlin',
    country: 'DE',
  };
  const ownFactors = async (profile: object): Promise<string[]> => {
    profiles.getById.mockResolvedValue(profile);

    const { factors } = await service.recomputeForProfileId('p1');

    return factors.filter(({ source }) => source === TrustFactorSource.CUSTOMER).map(({ id }) => id);
  };

  beforeEach(() => {
    jest.resetAllMocks();
    contributions.listTrustFactors.mockResolvedValue([]);
  });

  it('counts a complete profile, a wrong VAT id of a business, and automatic payment', async () => {
    await expect(ownFactors({ id: 'p1', userId: 'u1' })).resolves.toEqual([]);
    await expect(ownFactors(complete)).resolves.toEqual(['profile_complete']);
    await expect(
      ownFactors({
        id: 'p1',
        userId: 'u1',
        customerType: CustomerType.BUSINESS,
        vatIdValidationStatus: VatIdValidationStatus.INVALID,
      }),
    ).resolves.toEqual(['vat_id_invalid']);
    await expect(
      ownFactors({ id: 'p1', userId: 'u1', vatIdValidationStatus: VatIdValidationStatus.INVALID }),
    ).resolves.toEqual([]);
    await expect(
      ownFactors({
        id: 'p1',
        userId: 'u1',
        autoBillingEnabled: true,
        defaultPaymentMethodExternalId: 'pm_1',
        stripeCustomerId: 'cus_1',
      }),
    ).resolves.toEqual(['auto_billing_ready']);
    await expect(ownFactors({ id: 'p1', userId: 'u1', autoBillingEnabled: true })).resolves.toEqual([]);
  });

  it('announces another level to the customer', async () => {
    profiles.findByUserId.mockResolvedValue({ id: 'p1', userId: 'u1', trustLevel: CustomerTrustLevel.RED });
    contributions.listTrustFactors.mockResolvedValue([
      { id: 'active_or_past_subscription', label: 'x', description: 'x', points: 25, source: 'internal_billing' },
    ]);

    await expect(service.recomputeForUser('u1')).resolves.toMatchObject({ score: 125, level: 'green' });
    expect(contributions.listTrustFactors).toHaveBeenCalledWith({ kind: 'customer', profileId: 'p1', userId: 'u1' });
    expect(events.publish).toHaveBeenCalledWith(
      'customer_trust.level_changed',
      {
        userId: 'u1',
        profileId: 'p1',
        previousLevel: CustomerTrustLevel.RED,
        level: CustomerTrustLevel.GREEN,
        score: 125,
      },
      'u1',
    );
  });

  it('has no score for an account without a profile', async () => {
    profiles.findByUserId.mockResolvedValue(null);

    await expect(service.recomputeForUser('u1')).resolves.toBeNull();
  });

  it('survives an error in the background', async () => {
    const error = jest.spyOn(service['logger'], 'error').mockImplementation();

    profiles.findByUserId.mockRejectedValue(new Error('down'));
    service.triggerRecomputeForUser('u1');
    await new Promise((resolve) => setImmediate(resolve));

    expect(error).toHaveBeenCalledWith(expect.stringContaining('u1'), expect.any(Error));
  });
});
