import { CustomerTrustLevel, TrustFactorSource } from '@decabill/profiles-api';
import { VatIdValidationStatus } from '@decabill/tax-currency-api';

import { SupplierTrustScoreService } from './supplier-trust-score.service';

describe('SupplierTrustScoreService', () => {
  const profiles = { getById: jest.fn(), saveTrustScoreSnapshot: jest.fn() };
  const contributions = { listTrustFactors: jest.fn() };
  const events = { publish: jest.fn() };
  const service = new SupplierTrustScoreService(profiles as never, contributions as never, events as never);

  beforeEach(() => {
    jest.resetAllMocks();
    contributions.listTrustFactors.mockResolvedValue([]);
  });

  it('asks by the profile and announces another level without an account', async () => {
    profiles.getById.mockResolvedValue({
      id: 's1',
      supplierNumber: 'SUP-000001',
      trustLevel: CustomerTrustLevel.GREEN,
    });
    contributions.listTrustFactors.mockResolvedValue([
      { id: 'x', label: 'X', description: '', points: -60, source: 'internal_supplier' },
    ]);

    const { level, score } = await service.recomputeForProfileId('s1');

    expect(contributions.listTrustFactors).toHaveBeenCalledWith({ kind: 'supplier', profileId: 's1', userId: null });
    expect(profiles.saveTrustScoreSnapshot).toHaveBeenCalledWith('s1', expect.objectContaining({ trustScore: 40 }));
    expect(events.publish).toHaveBeenCalledWith(
      'supplier_trust.level_changed',
      { supplierNumber: 'SUP-000001', profileId: 's1', previousLevel: CustomerTrustLevel.GREEN, level, score },
      undefined,
    );
  });

  it.each([
    [VatIdValidationStatus.VALID, ['supplier_vat_id_validated']],
    [VatIdValidationStatus.INVALID, ['supplier_vat_id_invalid']],
    [VatIdValidationStatus.NONE, []],
  ])('counts a VAT id that is %s', async (vatIdValidationStatus, expected) => {
    profiles.getById.mockResolvedValue({ id: 's1', vatIdValidationStatus });

    const { factors } = await service.recomputeForProfileId('s1');

    expect(factors.filter(({ source }) => source === TrustFactorSource.SUPPLIER).map(({ id }) => id)).toEqual(expected);
  });
});
