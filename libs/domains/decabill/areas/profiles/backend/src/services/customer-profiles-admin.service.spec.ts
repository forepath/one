import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import { CustomerProfileAnswersService } from './customer-profile-answers.service';
import { CustomerProfilesAdminService } from './customer-profiles-admin.service';

describe('CustomerProfilesAdminService', () => {
  const customerProfilesRepository = {
    listPage: jest.fn(),
    getById: jest.fn(),
    findByUserId: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const customerProfilesService = {
    upsert: jest.fn(),
    revalidateVatId: jest.fn(),
    confirmVatId: jest.fn(),
  };
  const usersRepository = { findByIdForTenant: jest.fn() };
  const contributions = { assertDeletable: jest.fn() };
  const customerTrustScoreService = {
    ensureFreshSnapshot: jest.fn(),
    getSummaryForProfileId: jest.fn(),
    recomputeForProfileId: jest.fn(),
  };
  const events = { publishCustomer: jest.fn(), publishCustomData: jest.fn() };
  const accountNumbers = { findDebtorNumber: jest.fn(), findCreditorNumber: jest.fn() };
  const billingSearchIndexService = { scheduleUpsert: jest.fn(), scheduleDelete: jest.fn() };
  const offers = {
    getCustomerCounts: jest.fn(),
    getAdminCountsByStatus: jest.fn().mockResolvedValue({
      draft: 0,
      archived: 1,
      accepted: 0,
      declined: 0,
      expired: 0,
      revoked: 0,
    }),
  };
  const customerCurrencyService = {
    openItems: jest.fn().mockResolvedValue([]),
    tenantDefaultCurrency: jest.fn(() => 'EUR'),
    change: jest.fn(),
  };
  const channels = { isPostalDeliveryAvailable: () => false, supportsAutoPayment: () => false };
  const service = new CustomerProfilesAdminService(
    customerProfilesRepository as never,
    customerProfilesService as never,
    new CustomerProfileAnswersService(
      customerCurrencyService as never,
      usersRepository as never,
      channels,
      offers,
      accountNumbers,
    ),
    customerCurrencyService as never,
    customerTrustScoreService as never,
    contributions as never,
    events as never,
    usersRepository as never,
    billingSearchIndexService as never,
  );
  const profile = {
    id: 'profile-1',
    userId: 'user-1',
    customerNumber: 'CUS-000001',
    numberScope: '__shared__',
    firstName: 'Jane',
    lastName: 'Doe',
    email: 'jane@example.com',
    customData: {} as Record<string, string>,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const completeProfile = { ...profile, addressLine1: 'Street 1', postalCode: '10115', city: 'Berlin', country: 'DE' };

  beforeEach(() => {
    jest.clearAllMocks();
    usersRepository.findByIdForTenant.mockResolvedValue({ id: 'user-1', email: 'user@example.com' });
    customerProfilesService.upsert.mockReset();
    customerTrustScoreService.ensureFreshSnapshot.mockImplementation(async (value: unknown) => value);
    accountNumbers.findDebtorNumber.mockResolvedValue(null);
    contributions.assertDeletable.mockReset();
    customerCurrencyService.openItems.mockResolvedValue([]);
    customerCurrencyService.tenantDefaultCurrency.mockReturnValue('EUR');
  });

  it('create rejects duplicate profile for user', async () => {
    customerProfilesRepository.findByUserId.mockResolvedValue(profile);

    await expect(
      service.create({ userId: 'user-1', firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('create rejects unknown user', async () => {
    usersRepository.findByIdForTenant.mockResolvedValue(null);

    await expect(
      service.create({ userId: 'user-1', firstName: 'Jane', lastName: 'Doe', email: 'jane@example.com' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('delete stops when another area still needs the customer', async () => {
    customerProfilesRepository.getById.mockResolvedValue(profile);
    contributions.assertDeletable.mockRejectedValue(new BadRequestException('Customer has invoices'));

    await expect(service.delete('profile-1')).rejects.toThrow('Customer has invoices');
    expect(contributions.assertDeletable).toHaveBeenCalledWith({
      kind: 'customer',
      profileId: 'profile-1',
      userId: 'user-1',
    });
    expect(customerProfilesRepository.delete).not.toHaveBeenCalled();
  });

  it('delete removes the profile and its search document', async () => {
    customerProfilesRepository.getById.mockResolvedValue(profile);

    await service.delete('profile-1');

    expect(customerProfilesRepository.delete).toHaveBeenCalledWith('profile-1');
    expect(billingSearchIndexService.scheduleDelete).toHaveBeenCalledWith('customer-profiles', 'profile-1');
    expect(events.publishCustomer).toHaveBeenCalledWith('deleted', profile);
  });

  it('list maps profiles with user emails', async () => {
    customerProfilesRepository.listPage.mockResolvedValue({ items: [profile], total: 1 });

    const result = await service.list(10, 0);

    expect(result.items).toHaveLength(1);
    expect(result.items[0].userEmail).toBe('user@example.com');
    expect(result.items[0].customerNumber).toBe('CUS-000001');
    expect(result.total).toBe(1);
    expect(result.items[0]).not.toHaveProperty('customData');
    expect(result.items[0]).not.toHaveProperty('datevDebtorNumber');
  });

  it('getById returns profile with completeness, customData, and null DATEV debtor', async () => {
    customerProfilesRepository.getById.mockResolvedValue({
      ...completeProfile,
      customData: { erpId: 'ERP-1' },
    });

    const result = await service.getById('profile-1');

    expect(result.id).toBe('profile-1');
    expect(result.isComplete).toBe(true);
    expect(result.userEmail).toBe('user@example.com');
    expect(result.customerNumber).toBe('CUS-000001');
    expect(result.numberScope).toBe('__shared__');
    expect(result.datevDebtorNumber).toBeNull();
    expect(result.customData).toEqual({ erpId: 'ERP-1' });
    expect(result.offerCounts).toEqual({
      draft: 0,
      archived: 1,
      accepted: 0,
      declined: 0,
      expired: 0,
      revoked: 0,
    });
  });

  it('getById includes datevDebtorNumber when DATEV debtor account exists', async () => {
    customerProfilesRepository.getById.mockResolvedValue(profile);
    accountNumbers.findDebtorNumber.mockResolvedValue(10001);

    const result = await service.getById('profile-1');

    expect(result.datevDebtorNumber).toBe(10001);
    expect(accountNumbers.findDebtorNumber).toHaveBeenCalledWith('user-1');
  });

  it('create persists profile for valid user without customData on customer response', async () => {
    customerProfilesRepository.findByUserId.mockResolvedValue(null);
    customerProfilesService.upsert.mockResolvedValue({ ...profile, customData: { secret: 'x' } });

    const result = await service.create({
      userId: 'user-1',
      firstName: 'Jane',
      lastName: 'Doe',
      email: 'jane@example.com',
    });

    expect(result.userId).toBe('user-1');
    expect(result).not.toHaveProperty('customData');
    expect(customerProfilesService.upsert).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        firstName: 'Jane',
        lastName: 'Doe',
        email: 'jane@example.com',
      }),
    );
  });

  it('update persists profile changes without customData on customer response', async () => {
    customerProfilesRepository.getById.mockResolvedValue(profile);
    customerProfilesService.upsert.mockResolvedValue({ ...profile, country: 'DE', customData: { secret: 'x' } });

    const result = await service.update('profile-1', {
      firstName: 'Jane',
      lastName: 'Doe',
      email: 'jane@example.com',
      country: 'DE',
    } as never);

    expect(result.country).toBe('DE');
    expect(result).not.toHaveProperty('customData');
    expect(customerProfilesService.upsert).toHaveBeenCalledWith('user-1', expect.objectContaining({ country: 'DE' }));
  });

  it('getTrustScore returns recomputed trust detail', async () => {
    customerProfilesRepository.getById.mockResolvedValue(profile);
    customerTrustScoreService.getSummaryForProfileId.mockResolvedValue({
      score: 125,
      level: 'green',
      baseScore: 100,
      factors: [],
      computedAt: new Date(),
      sources: ['internal_billing'],
    });

    const result = await service.getTrustScore('profile-1');

    expect(result.profileId).toBe('profile-1');
    expect(result.score).toBe(125);
    expect(customerTrustScoreService.getSummaryForProfileId).toHaveBeenCalledWith('profile-1');
  });

  it('recomputeTrustScore forces a fresh trust snapshot', async () => {
    customerProfilesRepository.getById.mockResolvedValue(profile);
    customerTrustScoreService.recomputeForProfileId.mockResolvedValue({
      score: 118,
      level: 'yellow',
      baseScore: 100,
      factors: [],
      computedAt: new Date(),
      sources: ['internal_billing'],
    });

    const result = await service.recomputeTrustScore('profile-1');

    expect(result.profileId).toBe('profile-1');
    expect(result.score).toBe(118);
    expect(customerTrustScoreService.recomputeForProfileId).toHaveBeenCalledWith('profile-1');
  });

  it('addCustomData stores a new key and announces its name', async () => {
    customerProfilesRepository.getById.mockResolvedValue({ ...profile, customData: {} });
    customerProfilesRepository.update.mockResolvedValue({
      ...profile,
      customData: { erpId: 'ERP-1' },
    });

    const result = await service.addCustomData('profile-1', 'erpId', 'ERP-1');

    expect(result.customData).toEqual({ erpId: 'ERP-1' });
    expect(customerProfilesRepository.update).toHaveBeenCalledWith('profile-1', {
      customData: { erpId: 'ERP-1' },
    });
    expect(events.publishCustomData).toHaveBeenCalledWith(
      'customer',
      'added',
      expect.objectContaining({ userId: 'user-1' }),
      'erpId',
    );
  });

  it('addCustomData rejects duplicate keys', async () => {
    customerProfilesRepository.getById.mockResolvedValue({
      ...profile,
      customData: { erpId: 'ERP-1' },
    });

    await expect(service.addCustomData('profile-1', 'erpId', 'ERP-2')).rejects.toThrow(ConflictException);
    expect(customerProfilesRepository.update).not.toHaveBeenCalled();
  });

  it('updateCustomData updates an existing key', async () => {
    customerProfilesRepository.getById.mockResolvedValue({
      ...profile,
      customData: { erpId: 'ERP-1' },
    });
    customerProfilesRepository.update.mockResolvedValue({
      ...profile,
      customData: { erpId: 'ERP-2' },
    });

    const result = await service.updateCustomData('profile-1', 'erpId', 'ERP-2');

    expect(result.customData).toEqual({ erpId: 'ERP-2' });
    expect(events.publishCustomData).toHaveBeenCalledWith(
      'customer',
      'updated',
      expect.objectContaining({ userId: 'user-1' }),
      'erpId',
    );
  });

  it('updateCustomData rejects missing keys', async () => {
    customerProfilesRepository.getById.mockResolvedValue({ ...profile, customData: {} });

    await expect(service.updateCustomData('profile-1', 'missing', 'x')).rejects.toThrow(NotFoundException);
  });

  it('deleteCustomData removes an existing key', async () => {
    customerProfilesRepository.getById.mockResolvedValue({
      ...profile,
      customData: { erpId: 'ERP-1', other: 'y' },
    });
    customerProfilesRepository.update.mockResolvedValue({
      ...profile,
      customData: { other: 'y' },
    });

    const result = await service.deleteCustomData('profile-1', 'erpId');

    expect(result.customData).toEqual({ other: 'y' });
    expect(customerProfilesRepository.update).toHaveBeenCalledWith('profile-1', { customData: { other: 'y' } });
    expect(events.publishCustomData).toHaveBeenCalledWith(
      'customer',
      'deleted',
      expect.objectContaining({ userId: 'user-1' }),
      'erpId',
    );
  });

  it('deleteCustomData rejects missing keys', async () => {
    customerProfilesRepository.getById.mockResolvedValue({ ...profile, customData: {} });

    await expect(service.deleteCustomData('profile-1', 'missing')).rejects.toThrow(NotFoundException);
  });

  it('rejects invalid custom data keys', async () => {
    await expect(service.addCustomData('profile-1', 'bad key!', 'x')).rejects.toThrow(BadRequestException);
  });

  it.each(['__proto__', 'constructor', 'prototype'])('rejects the reserved custom data key %s', async (key) => {
    await expect(service.addCustomData('profile-1', key, 'x')).rejects.toThrow(BadRequestException);
    await expect(service.updateCustomData('profile-1', key, 'x')).rejects.toThrow(BadRequestException);
    await expect(service.deleteCustomData('profile-1', key)).rejects.toThrow(BadRequestException);
    expect(customerProfilesRepository.update).not.toHaveBeenCalled();
  });

  it('getById returns the tenant default currency (EUR) and changeability', async () => {
    customerProfilesRepository.getById.mockResolvedValue({ ...profile, billingCurrency: null });

    const result = await service.getById('profile-1');

    expect(result).toEqual(
      expect.objectContaining({
        billingCurrency: null,
        effectiveCurrency: 'EUR',
        currencyChangeable: true,
        currencyBlockers: [],
      }),
    );
  });

  it('getById lists what blocks a currency change', async () => {
    customerProfilesRepository.getById.mockResolvedValue({ ...profile, billingCurrency: 'CHF' });
    customerCurrencyService.openItems.mockResolvedValue([{ reason: 'open_positions', count: 3 }]);

    const result = await service.getById('profile-1');

    expect(result.effectiveCurrency).toBe('CHF');
    expect(result.currencyChangeable).toBe(false);
    expect(result.currencyBlockers).toEqual([{ reason: 'open_positions', count: 3 }]);
  });

  it('changeCurrency changes the currency of the profile user and returns the detail', async () => {
    customerProfilesRepository.getById.mockResolvedValue({ ...profile, billingCurrency: 'USD' });
    customerCurrencyService.change.mockResolvedValue('USD');

    const result = await service.changeCurrency('profile-1', 'USD');

    expect(customerCurrencyService.change).toHaveBeenCalledWith('user-1', 'USD');
    expect(result.effectiveCurrency).toBe('USD');
  });

  it('list items carry the effective currency', async () => {
    customerProfilesRepository.listPage.mockResolvedValue({ items: [{ ...profile, billingCurrency: null }], total: 1 });
    customerCurrencyService.tenantDefaultCurrency.mockReturnValue('CHF');

    const result = await service.list(10, 0);

    expect(result.items[0]).toEqual(expect.objectContaining({ billingCurrency: null, effectiveCurrency: 'CHF' }));
  });

  it('checks a VAT id again or accepts it', async () => {
    customerProfilesRepository.getById.mockResolvedValue(profile);
    customerProfilesService.revalidateVatId.mockResolvedValue({ ...profile, vatIdValidationStatus: 'pending' });
    customerProfilesService.confirmVatId.mockResolvedValue({ ...profile, vatIdValidationStatus: 'valid' });

    await expect(service.revalidateVatId('profile-1')).resolves.toMatchObject({ vatIdValidationStatus: 'pending' });
    await expect(service.markVatIdValidated('profile-1')).resolves.toMatchObject({ vatIdValidationStatus: 'valid' });
    expect(customerProfilesService.revalidateVatId).toHaveBeenCalledWith('user-1');
    expect(customerProfilesService.confirmVatId).toHaveBeenCalledWith('profile-1');
  });
});
