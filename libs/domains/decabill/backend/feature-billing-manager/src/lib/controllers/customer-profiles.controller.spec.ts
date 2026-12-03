import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { CustomerType } from '../constants/customer-type.constants';
import { VatIdValidationSource, VatIdValidationStatus } from '../constants/vat-id-validation.constants';
import { OfferProfileSummaryService } from '../offers/services/offer-profile-summary.service';
import { PaymentProcessorFactory } from '../payment-processors/payment-processor.factory';
import { CustomerCurrencyChangeBlockedException, CustomerCurrencyService } from '../services/customer-currency.service';
import { CustomerProfilesService } from '../services/customer-profiles.service';

import { CustomerProfilesController } from './customer-profiles.controller';

describe('CustomerProfilesController', () => {
  const customerProfilesService = {
    getByUserId: jest.fn(),
    upsert: jest.fn(),
    isPostalDeliveryAvailable: jest.fn(() => true),
    revalidateVatId: jest.fn(),
  };
  const paymentProcessorFactory = {
    getProcessor: jest.fn().mockReturnValue({ supportsAutoPayment: () => true }),
  };
  const offerProfileSummaryService = {
    getCustomerCounts: jest.fn().mockResolvedValue({ pendingOffersCount: 0, actionRequiredOffersCount: 0 }),
  };
  const customerCurrencyService = {
    openItems: jest.fn().mockResolvedValue([]),
    tenantDefaultCurrency: jest.fn(() => 'EUR'),
    change: jest.fn(),
  };
  let controller: CustomerProfilesController;

  beforeEach(async () => {
    jest.clearAllMocks();
    customerCurrencyService.openItems.mockResolvedValue([]);
    customerCurrencyService.tenantDefaultCurrency.mockReturnValue('EUR');
    const moduleRef = await Test.createTestingModule({
      controllers: [CustomerProfilesController],
      providers: [
        { provide: CustomerProfilesService, useValue: customerProfilesService },
        { provide: PaymentProcessorFactory, useValue: paymentProcessorFactory },
        { provide: OfferProfileSummaryService, useValue: offerProfileSummaryService },
        { provide: CustomerCurrencyService, useValue: customerCurrencyService },
      ],
    }).compile();

    controller = moduleRef.get(CustomerProfilesController);
  });

  it('returns null when no profile', async () => {
    customerProfilesService.getByUserId.mockResolvedValue(null);

    await expect(controller.get({ user: { id: 'user-1', roles: ['user'] } } as never)).resolves.toBeNull();
  });

  it('maps VAT fields on get', async () => {
    customerProfilesService.getByUserId.mockResolvedValue({
      id: 'p1',
      userId: 'user-1',
      customerNumber: 'CUS-000007',
      numberScope: '__shared__',
      firstName: 'Ada',
      lastName: 'Lovelace',
      company: 'Analytical Engines',
      customerType: CustomerType.BUSINESS,
      vatId: 'DE123456789',
      vatIdValidationStatus: VatIdValidationStatus.VALID,
      vatIdValidatedAt: new Date('2026-07-01T00:00:00Z'),
      vatIdValidationSource: VatIdValidationSource.VIES_SYNC,
      addressLine1: 'Street 1',
      postalCode: '10115',
      city: 'Berlin',
      country: 'DE',
      email: 'ada@example.com',
      autoBillingEnabled: false,
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-02T00:00:00Z'),
    });

    const result = await controller.get({ user: { id: 'user-1', roles: ['user'] } } as never);

    expect(result).toEqual(
      expect.objectContaining({
        customerNumber: 'CUS-000007',
        customerType: CustomerType.BUSINESS,
        vatId: 'DE123456789',
        vatIdValidationStatus: VatIdValidationStatus.VALID,
        vatIdValidationSource: VatIdValidationSource.VIES_SYNC,
        supportsAutoPayment: true,
      }),
    );
    expect(result).not.toHaveProperty('numberScope');
    expect(result).not.toHaveProperty('datevDebtorNumber');
  });

  it('upserts and maps response', async () => {
    customerProfilesService.upsert.mockResolvedValue({
      id: 'p1',
      userId: 'user-1',
      customerNumber: 'CUS-000007',
      firstName: 'Ada',
      lastName: 'Lovelace',
      customerType: CustomerType.CONSUMER,
      vatIdValidationStatus: VatIdValidationStatus.NONE,
      addressLine1: 'Street 1',
      postalCode: '10115',
      city: 'Berlin',
      country: 'DE',
      email: 'ada@example.com',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await controller.upsert(
      { firstName: 'Ada', lastName: 'Lovelace' } as never,
      { user: { id: 'user-1', roles: ['user'] } } as never,
    );

    expect(customerProfilesService.upsert).toHaveBeenCalledWith('user-1', expect.any(Object));
    expect(result.id).toBe('p1');
    expect(result.customerNumber).toBe('CUS-000007');
  });

  it('revalidateVatId maps VAT status fields', async () => {
    customerProfilesService.revalidateVatId.mockResolvedValue({
      id: 'p1',
      userId: 'user-1',
      firstName: 'Ada',
      lastName: 'Lovelace',
      customerType: CustomerType.BUSINESS,
      vatId: 'DE123456789',
      vatIdValidationStatus: VatIdValidationStatus.PENDING,
      vatIdValidationSource: VatIdValidationSource.VIES_ASYNC,
      addressLine1: 'Street 1',
      postalCode: '10115',
      city: 'Berlin',
      country: 'DE',
      email: 'ada@example.com',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await controller.revalidateVatId({ user: { id: 'user-1', roles: ['user'] } } as never);

    expect(result.vatIdValidationStatus).toBe(VatIdValidationStatus.PENDING);
  });

  it('throws when unauthenticated', async () => {
    await expect(controller.get({} as never)).rejects.toBeInstanceOf(BadRequestException);
    await expect(controller.upsert({} as never, {} as never)).rejects.toBeInstanceOf(BadRequestException);
    await expect(controller.revalidateVatId({} as never)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('falls back supportsAutoPayment when processor lookup fails', async () => {
    paymentProcessorFactory.getProcessor.mockImplementation(() => {
      throw new Error('missing processor');
    });
    customerProfilesService.getByUserId.mockResolvedValue({
      id: 'p1',
      userId: 'user-1',
      firstName: 'Ada',
      lastName: 'Lovelace',
      customerType: CustomerType.CONSUMER,
      vatIdValidationStatus: VatIdValidationStatus.NONE,
      addressLine1: 'Street 1',
      postalCode: '10115',
      city: 'Berlin',
      country: 'DE',
      email: 'ada@example.com',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const result = await controller.get({ user: { id: 'user-1', roles: ['user'] } } as never);

    expect(result?.supportsAutoPayment).toBe(false);
  });

  describe('billing currency', () => {
    const baseProfile = {
      id: 'p1',
      userId: 'user-1',
      customerNumber: 'CUS-000001',
      firstName: 'Ada',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const req = { user: { id: 'user-1', roles: ['user'] } } as never;

    it('returns the tenant default (EUR) as effective currency when none is stored', async () => {
      customerProfilesService.getByUserId.mockResolvedValue({ ...baseProfile, billingCurrency: null });

      const result = await controller.get(req);

      expect(result).toEqual(
        expect.objectContaining({
          billingCurrency: null,
          effectiveCurrency: 'EUR',
          currencyChangeable: true,
          currencyBlockers: [],
        }),
      );
      expect(customerCurrencyService.openItems).toHaveBeenCalledWith('user-1');
    });

    it('returns the stored currency and what blocks a change', async () => {
      customerProfilesService.getByUserId.mockResolvedValue({ ...baseProfile, billingCurrency: 'usd' });
      customerCurrencyService.openItems.mockResolvedValue([{ reason: 'subscriptions', count: 2 }]);

      const result = await controller.get(req);

      expect(result).toEqual(
        expect.objectContaining({
          billingCurrency: 'USD',
          effectiveCurrency: 'USD',
          currencyChangeable: false,
          currencyBlockers: [{ reason: 'subscriptions', count: 2 }],
        }),
      );
    });

    it('changes the currency through CustomerCurrencyService.change', async () => {
      customerCurrencyService.change.mockResolvedValue('USD');
      customerProfilesService.getByUserId.mockResolvedValue({ ...baseProfile, billingCurrency: 'USD' });

      const result = await controller.updateCurrency({ currency: 'USD' }, req);

      expect(customerCurrencyService.change).toHaveBeenCalledWith('user-1', 'USD');
      expect(result.effectiveCurrency).toBe('USD');
    });

    it('passes null to return to the tenant default', async () => {
      customerCurrencyService.change.mockResolvedValue('EUR');
      customerProfilesService.getByUserId.mockResolvedValue({ ...baseProfile, billingCurrency: null });

      await controller.updateCurrency({ currency: null }, req);
      await controller.updateCurrency({}, req);

      expect(customerCurrencyService.change).toHaveBeenNthCalledWith(1, 'user-1', null);
      expect(customerCurrencyService.change).toHaveBeenNthCalledWith(2, 'user-1', null);
    });

    it('propagates the 409 with blockers', async () => {
      customerCurrencyService.change.mockRejectedValue(
        new CustomerCurrencyChangeBlockedException([{ reason: 'invoices', count: 1 }]),
      );

      await expect(controller.updateCurrency({ currency: 'USD' }, req)).rejects.toBeInstanceOf(
        CustomerCurrencyChangeBlockedException,
      );
    });

    it('rejects unauthenticated currency changes', async () => {
      await expect(controller.updateCurrency({ currency: 'USD' }, {} as never)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });
});
