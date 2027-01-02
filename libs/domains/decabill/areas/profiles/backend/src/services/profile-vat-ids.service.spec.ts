import { VatIdValidationSource, VatIdValidationStatus } from '@decabill/tax-currency-api';

import { ProfileVatIdsService } from './profile-vat-ids.service';

describe('ProfileVatIdsService', () => {
  const vatIds = { validateOnProfileChange: jest.fn(), markValidatedByAdmin: jest.fn() };
  const service = new ProfileVatIdsService(vatIds as never);
  const validatedAt = new Date('2026-10-01');
  const result = {
    vatId: 'DE1',
    status: VatIdValidationStatus.VALID,
    validatedAt,
    source: VatIdValidationSource.ADMIN,
  };
  const columns = {
    vatId: 'DE1',
    vatIdValidationStatus: VatIdValidationStatus.VALID,
    vatIdValidatedAt: validatedAt,
    vatIdValidationSource: VatIdValidationSource.ADMIN,
  };

  beforeEach(() => {
    jest.resetAllMocks();
    vatIds.validateOnProfileChange.mockResolvedValue(result);
  });

  it('returns what has to be stored after a check', async () => {
    await expect(service.check({ id: 'p1', vatId: 'DE1', country: 'DE' }, 'u1')).resolves.toEqual(columns);
    expect(vatIds.validateOnProfileChange).toHaveBeenCalledWith({
      profileId: 'p1',
      userId: 'u1',
      vatId: 'DE1',
      country: 'DE',
    });
  });

  it('only checks after a change on which the VAT id depends', async () => {
    const profile = { id: 'p1', vatId: 'DE1', country: 'DE' };

    await expect(service.checkAfterChange(profile, 'u1', { ...profile }, {})).resolves.toBeNull();
    await expect(service.checkAfterChange(profile, 'u1', { ...profile }, { country: 'DE' })).resolves.toBeNull();
    expect(vatIds.validateOnProfileChange).not.toHaveBeenCalled();

    await expect(
      service.checkAfterChange(profile, 'u1', { ...profile, country: 'AT' }, { country: 'DE' }),
    ).resolves.toEqual(columns);
  });

  it('forgets the result when the VAT id is removed', async () => {
    await expect(
      service.checkAfterChange({ id: 'p1', vatId: null }, 'u1', { vatId: 'DE1' }, { vatId: null }),
    ).resolves.toMatchObject({ vatId: null, vatIdValidationStatus: VatIdValidationStatus.NONE });
    await expect(service.checkAfterChange({ id: 'p1' }, 'u1', null, {})).resolves.toBeNull();
  });

  it('takes the word of staff', () => {
    vatIds.markValidatedByAdmin.mockReturnValue(result);

    expect(service.confirm('DE1')).toEqual(columns);
  });
});
