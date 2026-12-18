import { BadRequestException } from '@nestjs/common';

import { CustomerType } from '../constants/customer-type.constants';
import { VatIdValidationSource, VatIdValidationStatus } from '../constants/vat-id-validation.constants';
import type { CustomerProfileEntity } from '../entities/customer-profile.entity';

import { CustomerProfilesService } from './customer-profiles.service';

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
  const createService = (repository: any) =>
    new CustomerProfilesService(
      repository,
      customerNumberSequencesRepository as never,
      vatIdValidationService as never,
    );

  beforeEach(() => {
    jest.clearAllMocks();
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
    } as any;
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
    } as any;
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
    const original = process.env['BILLING_DEFAULT_CURRENCY'];
    const repository = {
      findByUserId: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async (row) => ({ id: 'p1', ...row })),
      update: jest.fn(),
    } as any;
    const service = createService(repository);

    try {
      delete process.env['BILLING_DEFAULT_CURRENCY'];
      await service.upsert('user-1', { firstName: 'Jane' });
      expect(repository.create).toHaveBeenLastCalledWith(expect.objectContaining({ billingCurrency: 'EUR' }));

      process.env['BILLING_DEFAULT_CURRENCY'] = 'USD';
      await service.upsert('user-2', { firstName: 'John', billingCurrency: 'GBP' } as Partial<CustomerProfileEntity>);
      expect(repository.create).toHaveBeenLastCalledWith(expect.objectContaining({ billingCurrency: 'USD' }));
    } finally {
      if (original === undefined) {
        delete process.env['BILLING_DEFAULT_CURRENCY'];
      } else {
        process.env['BILLING_DEFAULT_CURRENCY'] = original;
      }
    }
  });

  it('never changes the billing currency through the generic update', async () => {
    const existing = { ...createCompleteProfile(), billingCurrency: null };
    const repository = {
      findByUserId: jest.fn().mockResolvedValue(existing),
      update: jest.fn().mockResolvedValue({ ...existing, firstName: 'Jane' }),
    } as any;
    const service = createService(repository);

    await service.upsert('user-1', { firstName: 'Jane', billingCurrency: 'USD' } as Partial<CustomerProfileEntity>);

    expect(repository.update).toHaveBeenCalledWith(
      'cp-1',
      expect.not.objectContaining({ billingCurrency: expect.anything() }),
    );
    expect(repository.update.mock.calls[0][1]).not.toHaveProperty('billingCurrency');
  });

  it('publishes customer_profile.created on create and customer_profile.updated on update', async () => {
    const notificationPublisher = { publishCustomerProfile: jest.fn() };
    const existing = createCompleteProfile();
    const repository = {
      findByUserId: jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(existing),
      create: jest.fn().mockResolvedValue({ id: 'p1', userId: 'user-1', customerNumber: 'CUS-000001' }),
      update: jest.fn().mockResolvedValue({ ...existing, firstName: 'Jane' }),
    } as any;
    const service = new CustomerProfilesService(
      repository,
      customerNumberSequencesRepository as never,
      vatIdValidationService as never,
      notificationPublisher as never,
    );

    await service.upsert('user-1', { firstName: 'Jane' });
    await service.upsert('user-1', { firstName: 'Jane' });

    expect(notificationPublisher.publishCustomerProfile).toHaveBeenNthCalledWith(
      1,
      'customer_profile.created',
      expect.objectContaining({ id: 'p1', userId: 'user-1' }),
    );
    expect(notificationPublisher.publishCustomerProfile).toHaveBeenNthCalledWith(
      2,
      'customer_profile.updated',
      expect.objectContaining({ id: existing.id }),
    );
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
    } as any;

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
    } as any;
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
    } as any;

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
    const repository = { findByUserId: jest.fn().mockResolvedValue(null) } as any;
    const service = createService(repository);

    await expect(service.revalidateVatId('user-1')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('markVatIdValidatedByAdmin persists admin validation', async () => {
    const profile = { ...createCompleteProfile(), vatId: 'FR12345678901' };
    const repository = {
      findByIdOrThrow: jest.fn().mockResolvedValue(profile),
      update: jest.fn().mockResolvedValue({ ...profile, vatIdValidationStatus: VatIdValidationStatus.VALID }),
    } as any;

    vatIdValidationService.markValidatedByAdmin.mockReturnValue({
      status: VatIdValidationStatus.VALID,
      source: VatIdValidationSource.ADMIN,
      validatedAt: new Date('2026-07-03T00:00:00Z'),
      vatId: 'FR12345678901',
    });
    const service = createService(repository);

    await service.markVatIdValidatedByAdmin('cp-1');

    expect(vatIdValidationService.markValidatedByAdmin).toHaveBeenCalledWith('FR12345678901');
    expect(repository.update).toHaveBeenCalledWith(
      'cp-1',
      expect.objectContaining({
        vatIdValidationStatus: VatIdValidationStatus.VALID,
        vatIdValidationSource: VatIdValidationSource.ADMIN,
      }),
    );
  });

  describe('notification routing', () => {
    const billingEmailPublisher = { publishNotificationRoutingChanged: jest.fn().mockResolvedValue(true) };

    beforeEach(() => billingEmailPublisher.publishNotificationRoutingChanged.mockClear());

    const createRoutingService = (repository: any) =>
      new CustomerProfilesService(
        repository,
        customerNumberSequencesRepository as never,
        vatIdValidationService as never,
        undefined,
        undefined,
        billingEmailPublisher as never,
      );

    it('stores the routing in canonical form and leaves it untouched when omitted', async () => {
      const existing = createCompleteProfile();
      const repository = {
        findByUserId: jest.fn().mockResolvedValue(existing),
        update: jest.fn(async (_id: string, patch: object) => ({ ...existing, ...patch })),
      } as any;
      const service = createRoutingService(repository);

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
      expect(billingEmailPublisher.publishNotificationRoutingChanged).toHaveBeenCalledTimes(1);
      expect(billingEmailPublisher.publishNotificationRoutingChanged).toHaveBeenCalledWith(
        'user-1',
        ['sales'],
        'john@example.com',
      );
    });

    it('refuses carbon copies without a recipient', async () => {
      const existing = createCompleteProfile();
      const repository = { findByUserId: jest.fn().mockResolvedValue(existing), update: jest.fn() } as any;

      await expect(
        createRoutingService(repository).upsert('user-1', {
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
      } as any;
      const service = createRoutingService(repository);

      await service.upsert('user-1', {
        email: 'new-main@example.com',
        notificationRouting: { invoicing: { email: 'attacker@example.com', cc: [] } },
      } as never);

      expect(billingEmailPublisher.publishNotificationRoutingChanged).toHaveBeenCalledWith(
        'user-1',
        ['invoicing'],
        'john@example.com',
      );

      billingEmailPublisher.publishNotificationRoutingChanged.mockClear();
      await service.upsert('user-1', {
        notificationRouting: { invoicing: { email: 'AP@example.com', cc: [] } },
      } as never);

      expect(billingEmailPublisher.publishNotificationRoutingChanged).not.toHaveBeenCalled();
    });

    it('announces routing set on a new profile (to the account email) and before the VAT check', async () => {
      const repository = {
        findByUserId: jest.fn().mockResolvedValue(null),
        create: jest.fn(async (row: object) => ({ id: 'cp-new', ...row })),
        update: jest.fn(),
      } as any;

      await createRoutingService(repository).upsert('user-1', {
        notificationRouting: { invoicing: { email: 'ap@example.com', cc: [] } },
      } as never);

      expect(billingEmailPublisher.publishNotificationRoutingChanged).toHaveBeenCalledWith(
        'user-1',
        ['invoicing'],
        undefined,
      );

      billingEmailPublisher.publishNotificationRoutingChanged.mockClear();
      const existing = { ...createCompleteProfile(), vatId: 'DE1' } as CustomerProfileEntity;
      const updating = {
        findByUserId: jest.fn().mockResolvedValue(existing),
        update: jest.fn(async (_id: string, patch: object) => ({ ...existing, ...patch })),
      } as any;

      vatIdValidationService.validateOnProfileChange.mockRejectedValueOnce(new Error('VIES down'));

      await expect(
        createRoutingService(updating).upsert('user-1', {
          vatId: 'DE2',
          notificationRouting: { payments: { email: 'treasury@example.com', cc: [] } },
        } as never),
      ).rejects.toThrow('VIES down');
      expect(billingEmailPublisher.publishNotificationRoutingChanged).toHaveBeenCalledWith(
        'user-1',
        ['payments'],
        'john@example.com',
      );
    });

    it('keeps the saved routing when the notice fails', async () => {
      const existing = createCompleteProfile();
      const repository = {
        findByUserId: jest.fn().mockResolvedValue(existing),
        update: jest.fn(async (_id: string, patch: object) => ({ ...existing, ...patch })),
      } as any;

      billingEmailPublisher.publishNotificationRoutingChanged.mockRejectedValueOnce(new Error('queue down'));

      await expect(
        createRoutingService(repository).upsert('user-1', {
          notificationRouting: { payments: { email: 'treasury@example.com', cc: [] } },
        } as never),
      ).resolves.toEqual(expect.objectContaining({ notificationRouting: expect.any(Object) }));
    });
  });

  describe('preferred delivery channel', () => {
    const postal = (available: boolean) => ({ getDefaultConfiguredProvider: () => (available ? {} : null) });
    const repositoryFor = (existing: CustomerProfileEntity | null) => ({
      findByUserId: jest.fn().mockResolvedValue(existing),
      update: jest.fn(async (_id: string, patch: Partial<CustomerProfileEntity>) => ({ ...existing, ...patch })),
      create: jest.fn(async (dto: Partial<CustomerProfileEntity>) => ({ id: 'cp-new', ...dto })),
    });
    const serviceWith = (repository: unknown, available: boolean) =>
      new CustomerProfilesService(
        repository as never,
        customerNumberSequencesRepository as never,
        vatIdValidationService as never,
        undefined,
        postal(available) as never,
      );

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

    it('reports whether letters can be chosen', () => {
      expect(serviceWith(repositoryFor(null), true).isPostalDeliveryAvailable()).toBe(true);
      expect(createService(repositoryFor(null)).isPostalDeliveryAvailable()).toBe(false);
    });
  });

  describe('isProfileComplete', () => {
    it('returns false when profile is null', () => {
      const repository = { findByUserId: jest.fn(), create: jest.fn(), update: jest.fn() } as any;
      const service = createService(repository);

      expect(service.isProfileComplete(null)).toBe(false);
    });

    it('returns false when a required field is null', () => {
      const repository = { findByUserId: jest.fn(), create: jest.fn(), update: jest.fn() } as any;
      const service = createService(repository);
      const profile = createCompleteProfile();

      delete profile.city;

      expect(service.isProfileComplete(profile)).toBe(false);
    });

    it('returns true when all required fields are present', () => {
      const repository = { findByUserId: jest.fn(), create: jest.fn(), update: jest.fn() } as any;
      const service = createService(repository);

      expect(service.isProfileComplete(createCompleteProfile())).toBe(true);
    });
  });
});
