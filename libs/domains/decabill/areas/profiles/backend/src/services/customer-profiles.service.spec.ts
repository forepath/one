import { CustomerType } from '@decabill/profiles-api';
import { VatIdValidationSource, VatIdValidationStatus } from '@decabill/tax-currency-api';
import { BadRequestException } from '@nestjs/common';

import type { CustomerProfileEntity } from '../entities/customer-profile.entity';

import { CustomerProfilesService } from './customer-profiles.service';
import { ProfileVatIdsService } from './profile-vat-ids.service';
import { RoutingChangeNoticesService } from './routing-change-notices.service';

describe('CustomerProfilesService', () => {
  const createCompleteProfile = (): CustomerProfileEntity =>
    ({
      id: 'cp-1',
      userId: 'user-1',
      customerNumber: 'CUS-000001',
      numberScope: '__shared__',
      firstName: 'John',
      lastName: 'Doe',
      email: 'john@example.com',
      addressLine1: '123 Main St',
      postalCode: '10115',
      city: 'Berlin',
      country: 'DE',
      vatIdValidationStatus: VatIdValidationStatus.NONE,
    }) as CustomerProfileEntity;
  const vatIdValidationService = {
    validateOnProfileChange: jest.fn().mockResolvedValue({
      status: VatIdValidationStatus.NONE,
      source: null,
      validatedAt: null,
      vatId: null,
    }),
    markValidatedByAdmin: jest.fn(),
    validateAsync: jest.fn(),
  };
  const customerNumberSequencesRepository = {
    nextCustomerNumber: jest.fn().mockResolvedValue({ number: 'CUS-000001', numberScope: '__shared__' }),
  };
  const currencies = { tenantDefaultCurrency: jest.fn(() => 'EUR') };
  const events = { publishCustomer: jest.fn() };
  const routingEmails = { send: jest.fn().mockResolvedValue(true) };
  const createService = (repository: unknown, isPostalDeliveryAvailable = false): CustomerProfilesService =>
    new CustomerProfilesService(
      repository as never,
      customerNumberSequencesRepository as never,
      new ProfileVatIdsService(vatIdValidationService as never),
      currencies as never,
      events as never,
      new RoutingChangeNoticesService(routingEmails as never),
      { isPostalDeliveryAvailable: () => isPostalDeliveryAvailable, supportsAutoPayment: () => false },
    );

  beforeEach(() => {
    jest.clearAllMocks();
    currencies.tenantDefaultCurrency.mockReturnValue('EUR');
    customerNumberSequencesRepository.nextCustomerNumber.mockResolvedValue({
      number: 'CUS-000001',
      numberScope: '__shared__',
    });
    vatIdValidationService.validateOnProfileChange.mockResolvedValue({
      status: VatIdValidationStatus.NONE,
      source: null,
      validatedAt: null,
      vatId: null,
    });
  });

  it('creates profile when missing and allocates customer number', async () => {
    const repository = {
      findByUserId: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({
        id: 'p1',
        userId: 'user-1',
        customerNumber: 'CUS-000001',
        numberScope: '__shared__',
        vatIdValidationStatus: VatIdValidationStatus.NONE,
      }),
      update: jest.fn().mockImplementation((_id, patch) => Promise.resolve({ id: 'p1', userId: 'user-1', ...patch })),
    };
    const service = createService(repository);
    const result = await service.upsert('user-1', { firstName: 'Jane' });

    expect(result.id).toBe('p1');
    expect(customerNumberSequencesRepository.nextCustomerNumber).toHaveBeenCalled();
    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        customerNumber: 'CUS-000001',
        numberScope: '__shared__',
      }),
    );
  });

  it('does not reallocate customer number on update', async () => {
    const existing = createCompleteProfile();
    const repository = {
      findByUserId: jest.fn().mockResolvedValue(existing),
      update: jest.fn().mockResolvedValue({ ...existing, firstName: 'Jane' }),
    };
    const service = createService(repository);

    await service.upsert('user-1', { firstName: 'Jane' });

    expect(customerNumberSequencesRepository.nextCustomerNumber).not.toHaveBeenCalled();
    expect(repository.update).toHaveBeenCalledWith(
      'cp-1',
      expect.not.objectContaining({
        customerNumber: expect.anything(),
        numberScope: expect.anything(),
      }),
    );
  });

  it('new profiles store the tenant default currency of their creation', async () => {
    const repository = {
      findByUserId: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async (row) => ({ id: 'p1', ...row })),
      update: jest.fn(),
    };
    const service = createService(repository);

    await service.upsert('user-1', { firstName: 'Jane' });
    expect(repository.create).toHaveBeenLastCalledWith(expect.objectContaining({ billingCurrency: 'EUR' }));

    currencies.tenantDefaultCurrency.mockReturnValue('USD');
    await service.upsert('user-2', { firstName: 'John', billingCurrency: 'GBP' } as never);
    expect(repository.create).toHaveBeenLastCalledWith(expect.objectContaining({ billingCurrency: 'USD' }));
  });

  it('never changes the billing currency through the generic update', async () => {
    const existing = { ...createCompleteProfile(), billingCurrency: null };
    const repository = {
      findByUserId: jest.fn().mockResolvedValue(existing),
      update: jest.fn().mockResolvedValue({ ...existing, firstName: 'Jane' }),
    };
    const service = createService(repository);

    await service.upsert('user-1', { firstName: 'Jane', billingCurrency: 'USD' } as never);

    expect(repository.update).toHaveBeenCalledWith(
      'cp-1',
      expect.not.objectContaining({ billingCurrency: expect.anything() }),
    );
    expect(repository.update.mock.calls[0][1]).not.toHaveProperty('billingCurrency');
  });

  it('publishes customer_profile.created on create and customer_profile.updated on update', async () => {
    const existing = createCompleteProfile();
    const repository = {
      findByUserId: jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(existing),
      create: jest.fn().mockResolvedValue({ id: 'p1', userId: 'user-1', customerNumber: 'CUS-000001' }),
      update: jest.fn().mockResolvedValue({ ...existing, firstName: 'Jane' }),
    };
    const service = createService(repository);

    await service.upsert('user-1', { firstName: 'Jane' });
    await service.upsert('user-1', { firstName: 'Jane' });

    expect(events.publishCustomer).toHaveBeenNthCalledWith(
      1,
      'created',
      expect.objectContaining({ id: 'p1', userId: 'user-1' }),
    );
    expect(events.publishCustomer).toHaveBeenNthCalledWith(2, 'updated', expect.objectContaining({ id: existing.id }));
  });

  it('infers business customer type from company and validates VAT on create', async () => {
    const repository = {
      findByUserId: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({
        id: 'p1',
        userId: 'user-1',
        customerNumber: 'CUS-000001',
        numberScope: '__shared__',
        company: 'Acme',
        customerType: CustomerType.BUSINESS,
        vatId: 'DE123456789',
        country: 'DE',
      }),
      update: jest.fn().mockImplementation((_id, patch) => Promise.resolve({ id: 'p1', userId: 'user-1', ...patch })),
    };

    vatIdValidationService.validateOnProfileChange.mockResolvedValue({
      status: VatIdValidationStatus.VALID,
      source: VatIdValidationSource.VIES_SYNC,
      validatedAt: new Date('2026-07-01T00:00:00Z'),
      vatId: 'DE123456789',
    });
    const service = createService(repository);

    await service.upsert('user-1', {
      company: 'Acme',
      vatId: 'de123456789',
      country: 'DE',
    });

    expect(repository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        customerType: CustomerType.BUSINESS,
        vatId: 'DE123456789',
        customerNumber: 'CUS-000001',
        numberScope: '__shared__',
      }),
    );
    expect(vatIdValidationService.validateOnProfileChange).toHaveBeenCalled();
    expect(repository.update).toHaveBeenCalledWith(
      'p1',
      expect.objectContaining({
        vatIdValidationStatus: VatIdValidationStatus.VALID,
        vatIdValidationSource: VatIdValidationSource.VIES_SYNC,
      }),
    );
  });

  it('clears VAT validation when vatId is removed', async () => {
    const existing = {
      ...createCompleteProfile(),
      vatId: 'DE123456789',
      vatIdValidationStatus: VatIdValidationStatus.VALID,
    };
    const repository = {
      findByUserId: jest.fn().mockResolvedValue(existing),
      update: jest
        .fn()
        .mockResolvedValueOnce({ ...existing, vatId: null })
        .mockResolvedValueOnce({
          ...existing,
          vatId: null,
          vatIdValidationStatus: VatIdValidationStatus.NONE,
          vatIdValidatedAt: null,
          vatIdValidationSource: null,
        }),
    };
    const service = createService(repository);

    await service.upsert('user-1', { vatId: null });

    expect(repository.update).toHaveBeenLastCalledWith(
      'cp-1',
      expect.objectContaining({
        vatId: null,
        vatIdValidationStatus: VatIdValidationStatus.NONE,
      }),
    );
  });

  it('revalidateVatId updates profile from validation service', async () => {
    const profile = { ...createCompleteProfile(), vatId: 'DE123456789' };
    const repository = {
      findByUserId: jest.fn().mockResolvedValue(profile),
      update: jest.fn().mockResolvedValue({ ...profile, vatIdValidationStatus: VatIdValidationStatus.VALID }),
    };

    vatIdValidationService.validateOnProfileChange.mockResolvedValue({
      status: VatIdValidationStatus.VALID,
      source: VatIdValidationSource.VIES_SYNC,
      validatedAt: new Date('2026-07-02T00:00:00Z'),
      vatId: 'DE123456789',
    });
    const service = createService(repository);

    await service.revalidateVatId('user-1');

    expect(repository.update).toHaveBeenCalledWith(
      'cp-1',
      expect.objectContaining({
        vatIdValidationStatus: VatIdValidationStatus.VALID,
        vatId: 'DE123456789',
      }),
    );
  });

  it('revalidateVatId throws when profile missing', async () => {
    const repository = { findByUserId: jest.fn().mockResolvedValue(null) };
    const service = createService(repository);

    await expect(service.revalidateVatId('user-1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('confirmVatId persists admin validation', async () => {
    const profile = { ...createCompleteProfile(), vatId: 'FR12345678901' };
    const repository = {
      getById: jest.fn().mockResolvedValue(profile),
      update: jest.fn().mockResolvedValue({ ...profile, vatIdValidationStatus: VatIdValidationStatus.VALID }),
    };

    vatIdValidationService.markValidatedByAdmin.mockReturnValue({
      status: VatIdValidationStatus.VALID,
      source: VatIdValidationSource.ADMIN,
      validatedAt: new Date('2026-07-03T00:00:00Z'),
      vatId: 'FR12345678901',
    });
    const service = createService(repository);

    await service.confirmVatId('cp-1');

    expect(vatIdValidationService.markValidatedByAdmin).toHaveBeenCalledWith('FR12345678901');
    expect(repository.update).toHaveBeenCalledWith(
      'cp-1',
      expect.objectContaining({
        vatIdValidationStatus: VatIdValidationStatus.VALID,
        vatIdValidationSource: VatIdValidationSource.ADMIN,
      }),
    );
    expect(events.publishCustomer).toHaveBeenCalledWith('updated', expect.any(Object), ['vat_id_validated']);
  });

  describe('notification routing', () => {
    it('stores the routing in canonical form and leaves it untouched when omitted', async () => {
      const existing = createCompleteProfile();
      const repository = {
        findByUserId: jest.fn().mockResolvedValue(existing),
        update: jest.fn(async (_id: string, patch: object) => ({ ...existing, ...patch })),
      };
      const service = createService(repository);

      await service.upsert('user-1', {
        notificationRouting: {
          sales: { email: ' purchasing@example.com ', cc: ['purchasing@example.com', 'boss@example.com'] },
          contracts: { email: '' },
        },
      } as never);

      expect(repository.update).toHaveBeenCalledWith(
        'cp-1',
        expect.objectContaining({
          notificationRouting: { sales: { email: 'purchasing@example.com', cc: ['boss@example.com'] } },
        }),
      );

      await service.upsert('user-1', { firstName: 'Jane' });

      expect(repository.update.mock.calls[1][1]).not.toHaveProperty('notificationRouting');
      // Every group change is announced (once: the second save left the routing untouched).
      expect(routingEmails.send).toHaveBeenCalledTimes(1);
      expect(routingEmails.send).toHaveBeenCalledWith('user-1', ['sales'], 'john@example.com', undefined);
    });

    it('refuses carbon copies without a recipient', async () => {
      const existing = createCompleteProfile();
      const repository = { findByUserId: jest.fn().mockResolvedValue(existing), update: jest.fn() };

      await expect(
        createService(repository).upsert('user-1', {
          notificationRouting: { invoicing: { email: '', cc: ['a@example.com'] } },
        } as never),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('sends the security notice to the previous profile email when invoicing / payments routing changes', async () => {
      const existing = {
        ...createCompleteProfile(),
        notificationRouting: { invoicing: { email: 'ap@example.com', cc: [] } },
      } as CustomerProfileEntity;
      const repository = {
        findByUserId: jest.fn().mockResolvedValue(existing),
        update: jest.fn(async (_id: string, patch: object) => ({ ...existing, ...patch })),
      };
      const service = createService(repository);

      await service.upsert('user-1', {
        email: 'new-main@example.com',
        notificationRouting: { invoicing: { email: 'attacker@example.com', cc: [] } },
      } as never);

      expect(routingEmails.send).toHaveBeenCalledWith('user-1', ['invoicing'], 'john@example.com', undefined);

      routingEmails.send.mockClear();
      await service.upsert('user-1', {
        notificationRouting: { invoicing: { email: 'AP@example.com', cc: [] } },
      } as never);

      expect(routingEmails.send).not.toHaveBeenCalled();
    });

    it('announces routing set on a new profile (to the account email) and before the VAT check', async () => {
      const repository = {
        findByUserId: jest.fn().mockResolvedValue(null),
        create: jest.fn(async (row: object) => ({ id: 'cp-new', ...row })),
        update: jest.fn(),
      };

      await createService(repository).upsert('user-1', {
        notificationRouting: { invoicing: { email: 'ap@example.com', cc: [] } },
      } as never);

      expect(routingEmails.send).toHaveBeenCalledWith('user-1', ['invoicing'], undefined, undefined);

      routingEmails.send.mockClear();
      const existing = { ...createCompleteProfile(), vatId: 'DE1' } as CustomerProfileEntity;
      const updating = {
        findByUserId: jest.fn().mockResolvedValue(existing),
        update: jest.fn(async (_id: string, patch: object) => ({ ...existing, ...patch })),
      };

      vatIdValidationService.validateOnProfileChange.mockRejectedValueOnce(new Error('VIES down'));

      await expect(
        createService(updating).upsert('user-1', {
          vatId: 'DE2',
          notificationRouting: { payments: { email: 'treasury@example.com', cc: [] } },
        } as never),
      ).rejects.toThrow('VIES down');
      expect(routingEmails.send).toHaveBeenCalledWith('user-1', ['payments'], 'john@example.com', undefined);
    });

    it('keeps the saved routing when the notice fails', async () => {
      const existing = createCompleteProfile();
      const repository = {
        findByUserId: jest.fn().mockResolvedValue(existing),
        update: jest.fn(async (_id: string, patch: object) => ({ ...existing, ...patch })),
      };

      routingEmails.send.mockRejectedValueOnce(new Error('queue down'));

      await expect(
        createService(repository).upsert('user-1', {
          notificationRouting: { payments: { email: 'treasury@example.com', cc: [] } },
        } as never),
      ).resolves.toEqual(expect.objectContaining({ notificationRouting: expect.any(Object) }));
    });
  });

  describe('preferred delivery channel', () => {
    const repositoryFor = (existing: CustomerProfileEntity | null) => ({
      findByUserId: jest.fn().mockResolvedValue(existing),
      update: jest.fn(async (_id: string, patch: Partial<CustomerProfileEntity>) => ({ ...existing, ...patch })),
      create: jest.fn(async (dto: Partial<CustomerProfileEntity>) => ({ id: 'cp-new', ...dto })),
    });
    const serviceWith = (repository: unknown, available: boolean): CustomerProfilesService =>
      createService(repository, available);

    it('stores letter when a postal provider is configured and the address is complete', async () => {
      const repository = repositoryFor(createCompleteProfile());

      await serviceWith(repository, true).upsert('user-1', { preferredDeliveryChannel: 'letter' } as never);

      expect(repository.update).toHaveBeenCalledWith(
        'cp-1',
        expect.objectContaining({ preferredDeliveryChannel: 'letter' }),
      );
    });

    it('refuses letter without postal provider or without complete address', async () => {
      await expect(
        serviceWith(repositoryFor(createCompleteProfile()), false).upsert('user-1', {
          preferredDeliveryChannel: 'letter',
        } as never),
      ).rejects.toThrow('Delivery by letter is not available');

      await expect(
        serviceWith(repositoryFor(createCompleteProfile()), true).upsert('user-1', {
          preferredDeliveryChannel: 'letter',
          city: '',
        } as never),
      ).rejects.toThrow(/complete postal address/);
    });

    it('keeps saving other fields when the provider is removed later, and always allows email', async () => {
      const letterCustomer = {
        ...createCompleteProfile(),
        preferredDeliveryChannel: 'letter',
      } as CustomerProfileEntity;

      await expect(
        serviceWith(repositoryFor(letterCustomer), false).upsert('user-1', { phone: '+49 30 1' } as never),
      ).resolves.toBeDefined();
      await expect(
        serviceWith(repositoryFor(letterCustomer), false).upsert('user-1', {
          preferredDeliveryChannel: 'email',
        } as never),
      ).resolves.toBeDefined();
      // Removing the address while letters are preferred is refused.
      await expect(
        serviceWith(repositoryFor(letterCustomer), true).upsert('user-1', { addressLine1: '' } as never),
      ).rejects.toThrow(/complete postal address/);
    });
  });
});
