import { CustomerType } from '@decabill/profiles-api';
import { VatIdValidationStatus } from '@decabill/tax-currency-api';

import { ProfileVatIdsService } from './profile-vat-ids.service';
import { SupplierProfilesService } from './supplier-profiles.service';

describe('SupplierProfilesService', () => {
  const repository = { getById: jest.fn(), create: jest.fn(), update: jest.fn() };
  const numbers = { nextSupplierNumber: jest.fn() };
  const vatIds = { validateOnProfileChange: jest.fn(), markValidatedByAdmin: jest.fn() };
  const service = new SupplierProfilesService(
    repository as never,
    numbers as never,
    new ProfileVatIdsService(vatIds as never),
  );
  const checked = {
    vatId: 'DE123456789',
    status: VatIdValidationStatus.VALID,
    validatedAt: new Date('2026-10-01'),
    source: 'vies',
  };

  beforeEach(() => {
    jest.resetAllMocks();
    numbers.nextSupplierNumber.mockResolvedValue({ number: 'SUP-000001', numberScope: 'shared' });
    repository.create.mockImplementation(async (profile) => ({ id: 's1', ...profile }));
    repository.update.mockImplementation(async (id, patch) => ({ id, ...patch }));
  });

  it('gives a new supplier a number and infers the type from the company', async () => {
    await expect(service.create({ company: 'Acme', ourCustomerNumber: ' 42 ' })).resolves.toEqual(
      expect.objectContaining({
        supplierNumber: 'SUP-000001',
        numberScope: 'shared',
        customerType: CustomerType.BUSINESS,
        ourCustomerNumber: '42',
        vatIdValidationStatus: VatIdValidationStatus.NONE,
        customData: {},
      }),
    );
    await expect(service.create({ firstName: 'Ada' })).resolves.toEqual(
      expect.objectContaining({ customerType: CustomerType.CONSUMER }),
    );
    expect(vatIds.validateOnProfileChange).not.toHaveBeenCalled();
  });

  it('checks a new VAT id', async () => {
    vatIds.validateOnProfileChange.mockResolvedValue(checked);

    await service.create({ company: 'Acme', vatId: 'de 123456789', country: 'DE' });

    expect(vatIds.validateOnProfileChange).toHaveBeenCalledWith({
      profileId: 's1',
      userId: 's1',
      vatId: 'DE123456789',
      country: 'DE',
    });
    expect(repository.update).toHaveBeenCalledWith('s1', {
      vatId: 'DE123456789',
      vatIdValidationStatus: VatIdValidationStatus.VALID,
      vatIdValidatedAt: checked.validatedAt,
      vatIdValidationSource: 'vies',
    });
  });

  it('does not check the VAT id again when another field changes', async () => {
    const existing = { id: 's1', company: 'Acme', customerType: CustomerType.BUSINESS, vatId: 'DE123456789' };

    repository.getById.mockResolvedValue(existing);
    repository.update.mockResolvedValue({ ...existing, city: 'Bonn' });

    await service.update('s1', { city: 'Bonn' });

    expect(vatIds.validateOnProfileChange).not.toHaveBeenCalled();
    expect(repository.update).toHaveBeenCalledTimes(1);
  });

  it('forgets the result of the check together with the VAT id', async () => {
    const existing = { id: 's1', company: 'Acme', customerType: CustomerType.BUSINESS, vatId: 'DE123456789' };

    repository.getById.mockResolvedValue(existing);
    repository.update.mockResolvedValue({ ...existing, vatId: null });

    await service.update('s1', { vatId: '' });

    expect(repository.update).toHaveBeenLastCalledWith('s1', {
      vatId: null,
      vatIdValidationStatus: VatIdValidationStatus.NONE,
      vatIdValidatedAt: null,
      vatIdValidationSource: null,
    });
  });

  it('checks again on request and takes the word of an administrator', async () => {
    repository.getById.mockResolvedValue({ id: 's1', vatId: 'DE123456789', country: 'DE' });
    vatIds.validateOnProfileChange.mockResolvedValue(checked);
    vatIds.markValidatedByAdmin.mockReturnValue({ ...checked, source: 'admin' });

    await expect(service.revalidateVatId('s1')).resolves.toEqual(
      expect.objectContaining({ vatIdValidationSource: 'vies' }),
    );
    await expect(service.confirmVatId('s1')).resolves.toEqual(
      expect.objectContaining({ vatIdValidationSource: 'admin' }),
    );
  });
});
