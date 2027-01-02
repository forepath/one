import { registerProviderKind } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { BillingIntervalType, ServicePlanEntity } from '../entities/service-plan.entity';
import { ServicePlanPriceVariantsRepository } from '../repositories/service-plan-price-variants.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { BillingDocumentTermsConfigService } from '../services/billing-document-terms-config.service';
import { CurrencyPricingService } from '../services/currency-pricing.service';
import { CustomerCatalogPricingService } from '../services/customer-catalog-pricing.service';
import { CustomerCurrencyService } from '../services/customer-currency.service';
import { InvoiceTaxContextService } from '../services/invoice-tax-context.service';
import { PlanInfrastructurePriceService } from '../services/plan-infrastructure-price.service';
import { PricingService } from '../services/pricing.service';
import { ProviderLocationsService } from '../services/provider-locations.service';
import { ProviderServerTypesService } from '../services/provider-server-types.service';
import { TaxCalculationService } from '../services/tax-calculation.service';
import { TaxRateConfigService } from '../services/tax-rate-config.service';
import { WithdrawalPolicyService } from '../services/withdrawal-policy.service';
import { registerTestClouds } from '../testing/clouds.testing';

import { PublicServicePlanOfferingsController } from './public-service-plan-offerings.controller';

const savedHetznerToken = process.env['HETZNER_API_TOKEN'];

beforeAll(() => {
  process.env['HETZNER_API_TOKEN'] = 'test-token';
});

afterAll(() => {
  if (savedHetznerToken === undefined) {
    delete process.env['HETZNER_API_TOKEN'];
  } else {
    process.env['HETZNER_API_TOKEN'] = savedHetznerToken;
  }
});

describe('PublicServicePlanOfferingsController', () => {
  beforeAll(() => registerTestClouds());

  const planRow = {
    id: '11111111-1111-4111-8111-111111111111',
    serviceTypeId: '22222222-2222-4222-8222-222222222222',
    tenantId: 'default',
    name: 'Pro',
    description: 'Full stack',
    billingIntervalType: BillingIntervalType.MONTH,
    billingIntervalValue: 1,
    billInAdvance: false,
    autoRecalculatePriceDaily: false,
    orderingHighlights: [{ icon: 'check', text: 'Included' }],
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    serviceType: { name: 'Agent Hosting' },
  } as ServicePlanEntity;
  let controller: PublicServicePlanOfferingsController;
  let findAllActiveWithServiceType: jest.Mock;
  let calculate: jest.Mock;
  const customerCurrency = { resolve: jest.fn(), tenantDefaultCurrency: jest.fn(() => 'EUR') };
  const currencyPricing = { priceMany: jest.fn() };
  const currencyProviders = [
    CustomerCatalogPricingService,
    { provide: DataSource, useValue: { query: jest.fn() } },
    { provide: CurrencyPricingService, useValue: currencyPricing },
    { provide: CustomerCurrencyService, useValue: customerCurrency },
  ];

  beforeEach(async () => {
    jest.clearAllMocks();
    customerCurrency.tenantDefaultCurrency.mockReturnValue('EUR');
    findAllActiveWithServiceType = jest.fn().mockResolvedValue([planRow]);
    calculate = jest.fn().mockReturnValue({
      basePrice: 10,
      marginPercent: 10,
      marginFixed: 1,
      totalPrice: 12,
    });

    const moduleRef = await Test.createTestingModule({
      controllers: [PublicServicePlanOfferingsController],
      providers: [
        {
          provide: ServicePlansRepository,
          useValue: { findAllActiveWithServiceType },
        },
        { provide: PricingService, useValue: { calculate } },
        TaxRateConfigService,
        TaxCalculationService,
        BillingDocumentTermsConfigService,
        {
          provide: InvoiceTaxContextService,
          useValue: {
            resolveIssuerDefault: jest.fn().mockResolvedValue({
              treatment: {
                taxMode: 'domestic_vat',
                taxCountryCode: 'DE',
                chargeVat: true,
                invoiceNote: '',
                einvoiceTaxCategoryCode: 'S',
                issuerIsInEu: true,
              },
              forceChargeNonEuIssuerEuB2b: false,
            }),
          },
        },
        { provide: ProviderServerTypesService, useValue: { getServerTypes: jest.fn().mockResolvedValue([]) } },
        PlanInfrastructurePriceService,
        { provide: ProviderLocationsService, useValue: {} },
        { provide: ServicePlanPriceVariantsRepository, useValue: { findByPlanId: jest.fn(async () => []) } },
        { provide: WithdrawalPolicyService, useValue: new WithdrawalPolicyService() },
        ...currencyProviders,
      ],
    }).compile();

    controller = moduleRef.get(PublicServicePlanOfferingsController);
  });

  it('leaves domain plans out unless their service type is asked for', async () => {
    const domainPlan = {
      ...planRow,
      id: '33333333-3333-4333-8333-333333333333',
      serviceType: { name: 'Domains', provider: 'test-registrar' },
    } as ServicePlanEntity;

    registerProviderKind('test-registrar', 'domain');
    findAllActiveWithServiceType.mockResolvedValue([domainPlan, planRow]);

    expect((await controller.list()).map(({ id }) => id)).toEqual([planRow.id]);
    expect((await controller.getCheapest()).id).toBe(planRow.id);
    expect(
      (await controller.list(undefined, undefined, planRow.serviceTypeId as string)).map(({ id }) => id),
    ).toContain(domainPlan.id);
  });

  it('returns mapped offerings with totalPrice from PricingService', async () => {
    const result = await controller.list(undefined, undefined, undefined);

    expect(findAllActiveWithServiceType).toHaveBeenCalledWith(undefined);
    expect(calculate).toHaveBeenCalledWith(planRow);
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      id: planRow.id,
      name: 'Pro',
      description: 'Full stack',
      serviceTypeId: planRow.serviceTypeId,
      serviceTypeName: 'Agent Hosting',
      serviceKind: 'server',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      billInAdvance: false,
      autoRecalculatePriceDaily: false,
      currency: 'EUR',
      totalPrice: 12,
      totalGross: 14.28,
      taxRate: 19,
      orderingHighlights: [{ icon: 'check', text: 'Included' }],
      allowCustomerLocationSelection: false,
      allowCustomerServerTypeSelection: false,
      allowCustomerOsImageSelection: false,
      allowCustomerProviderSelection: false,
      allowedProviders: [],
      withdrawalPolicy: {
        periodDays: 14,
        allowedAfterProvisioning: true,
        unprovisionedAlwaysWithdrawable: true,
        provisionedRefundPolicy: 'unused_period_prorated',
      },
      effectiveDocumentTerms: {
        paymentDueDays: 14,
        deliveryTermsCode: null,
        deliveryTermsPlace: null,
        deliveryTermsText: null,
      },
    });
  });

  it('includes totalGrossFrom when customer server type selection lowers the price', async () => {
    const selectablePlan = {
      ...planRow,
      allowCustomerServerTypeSelection: true,
      allowedServerTypes: ['cx11', 'cpx11'],
      providerConfigDefaults: { serverType: 'cpx11' },
      serviceType: { name: 'Agent Hosting', provider: 'hetzner', providerDefaults: {} },
    } as unknown as ServicePlanEntity;
    const getServerTypes = jest.fn().mockResolvedValue([
      { id: 'cx11', priceMonthly: 4.15 },
      { id: 'cpx11', priceMonthly: 6.49 },
    ]);

    findAllActiveWithServiceType.mockResolvedValue([selectablePlan]);
    calculate.mockImplementation((row: ServicePlanEntity, baseOverride?: number) => {
      const base = baseOverride ?? 12;

      return {
        basePrice: base,
        marginPercent: 0,
        marginFixed: 0,
        totalPrice: base,
      };
    });

    const moduleRef = await Test.createTestingModule({
      controllers: [PublicServicePlanOfferingsController],
      providers: [
        {
          provide: ServicePlansRepository,
          useValue: { findAllActiveWithServiceType },
        },
        { provide: PricingService, useValue: { calculate } },
        TaxRateConfigService,
        TaxCalculationService,
        BillingDocumentTermsConfigService,
        {
          provide: InvoiceTaxContextService,
          useValue: {
            resolveIssuerDefault: jest.fn().mockResolvedValue({
              treatment: {
                taxMode: 'domestic_vat',
                taxCountryCode: 'DE',
                chargeVat: true,
                invoiceNote: '',
                einvoiceTaxCategoryCode: 'S',
                issuerIsInEu: true,
              },
              forceChargeNonEuIssuerEuB2b: false,
            }),
          },
        },
        { provide: ProviderServerTypesService, useValue: { getServerTypes } },
        PlanInfrastructurePriceService,
        { provide: ProviderLocationsService, useValue: {} },
        { provide: ServicePlanPriceVariantsRepository, useValue: { findByPlanId: jest.fn(async () => []) } },
        { provide: WithdrawalPolicyService, useValue: new WithdrawalPolicyService() },
        ...currencyProviders,
      ],
    }).compile();
    const localController = moduleRef.get(PublicServicePlanOfferingsController);
    const result = await localController.list(undefined, undefined, undefined);

    expect(getServerTypes).toHaveBeenCalledWith('hetzner', {});
    expect(result[0].totalPrice).toBe(12);
    expect(result[0].totalGross).toBeCloseTo(14.28, 2);
    expect(result[0].totalPriceFrom).toBeCloseTo(4.15, 2);
    expect(result[0].totalGrossFrom).toBeCloseTo(4.94, 2);
  });

  it('does not expose internal pricing fields on response objects', async () => {
    const result = await controller.list(10, 0, undefined);
    const json = JSON.parse(JSON.stringify(result[0]));

    expect(json).not.toHaveProperty('basePrice');
    expect(json).not.toHaveProperty('marginPercent');
    expect(json).not.toHaveProperty('providerConfigDefaults');
    expect(json).not.toHaveProperty('isActive');
  });

  it('forwards serviceTypeId to repository', async () => {
    findAllActiveWithServiceType.mockResolvedValue([]);
    await controller.list(undefined, undefined, '22222222-2222-4222-8222-222222222222');
    expect(findAllActiveWithServiceType).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222');
  });

  it('caps limit at 100', async () => {
    findAllActiveWithServiceType.mockResolvedValue(Array.from({ length: 120 }, () => planRow));

    await expect(controller.list(999, 0, undefined)).resolves.toHaveLength(100);
    await expect(controller.list(999, 110, undefined)).resolves.toHaveLength(10);
  });

  it('leaves out plans whose providers have no credentials unless they run in the customer cloud', async () => {
    const saved = process.env['HETZNER_API_TOKEN'];
    const hetznerPlan = { ...planRow, serviceType: { name: 'Server', provider: 'hetzner' } } as ServicePlanEntity;

    findAllActiveWithServiceType.mockResolvedValue([hetznerPlan]);
    delete process.env['HETZNER_API_TOKEN'];

    await expect(controller.list()).resolves.toEqual([]);

    findAllActiveWithServiceType.mockResolvedValue([{ ...hetznerPlan, customerCloudAccountMode: 'required' }]);
    await expect(controller.list()).resolves.toHaveLength(1);

    process.env['HETZNER_API_TOKEN'] = saved;
  });

  it('uses empty serviceTypeName when relation missing', async () => {
    const rowNoType = { ...planRow, serviceType: undefined } as ServicePlanEntity;

    findAllActiveWithServiceType.mockResolvedValue([rowNoType]);
    calculate.mockReturnValue({ totalPrice: 5, basePrice: 5, marginPercent: 0, marginFixed: 0 });
    const result = await controller.list(10, 0, undefined);

    expect(result[0].serviceTypeName).toBe('');
  });

  describe('getCheapest', () => {
    const planCheap = {
      ...planRow,
      id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',
      name: 'Basic',
    } as unknown as ServicePlanEntity;
    const planExpensive = {
      ...planRow,
      id: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',
      name: 'Enterprise',
    } as unknown as ServicePlanEntity;

    it('returns the plan with the lowest totalGross', async () => {
      findAllActiveWithServiceType.mockResolvedValue([planExpensive, planCheap]);
      calculate.mockImplementation((row: ServicePlanEntity) => ({
        basePrice: 0,
        marginPercent: 0,
        marginFixed: 0,
        totalPrice: row.name === 'Basic' ? 9.99 : 99,
      }));

      const result = await controller.getCheapest(undefined);

      expect(findAllActiveWithServiceType).toHaveBeenCalledWith(undefined);
      expect(result.id).toBe(planCheap.id);
      expect(result.totalPrice).toBe(9.99);
    });

    it('prefers totalGrossFrom over totalGross when comparing cheapest offering', async () => {
      const expensiveDefault = {
        ...planRow,
        id: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',
        name: 'Expensive default',
        allowCustomerServerTypeSelection: false,
      } as unknown as ServicePlanEntity;
      const cheaperFrom = {
        ...planRow,
        id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',
        name: 'Selectable cheaper',
        allowCustomerServerTypeSelection: true,
        allowedServerTypes: ['cx11'],
        providerConfigDefaults: { serverType: 'cpx11' },
        serviceType: { name: 'Agent Hosting', provider: 'hetzner', providerDefaults: {} },
      } as unknown as ServicePlanEntity;
      const getServerTypes = jest.fn().mockResolvedValue([{ id: 'cx11', priceMonthly: 3 }]);

      findAllActiveWithServiceType.mockResolvedValue([expensiveDefault, cheaperFrom]);
      calculate.mockImplementation((row: ServicePlanEntity, baseOverride?: number) => {
        const totalPrice = baseOverride ?? (row.name === 'Expensive default' ? 20 : 15);

        return { basePrice: totalPrice, marginPercent: 0, marginFixed: 0, totalPrice };
      });

      const moduleRef = await Test.createTestingModule({
        controllers: [PublicServicePlanOfferingsController],
        providers: [
          {
            provide: ServicePlansRepository,
            useValue: { findAllActiveWithServiceType },
          },
          { provide: PricingService, useValue: { calculate } },
          TaxRateConfigService,
          TaxCalculationService,
          BillingDocumentTermsConfigService,
          {
            provide: InvoiceTaxContextService,
            useValue: {
              resolveIssuerDefault: jest.fn().mockResolvedValue({
                treatment: {
                  taxMode: 'domestic_vat',
                  taxCountryCode: 'DE',
                  chargeVat: true,
                  invoiceNote: '',
                  einvoiceTaxCategoryCode: 'S',
                  issuerIsInEu: true,
                },
                forceChargeNonEuIssuerEuB2b: false,
              }),
            },
          },
          { provide: ProviderServerTypesService, useValue: { getServerTypes } },
          PlanInfrastructurePriceService,
          { provide: ProviderLocationsService, useValue: {} },
          { provide: ServicePlanPriceVariantsRepository, useValue: { findByPlanId: jest.fn(async () => []) } },
          { provide: WithdrawalPolicyService, useValue: new WithdrawalPolicyService() },
          ...currencyProviders,
        ],
      }).compile();
      const localController = moduleRef.get(PublicServicePlanOfferingsController);
      const result = await localController.getCheapest(undefined);

      expect(result.id).toBe(cheaperFrom.id);
      expect(result.totalGrossFrom).toBeCloseTo(3.57, 2);
    });

    it('breaks ties with lexicographically smaller plan id', async () => {
      const planA = { ...planRow, id: 'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', name: 'A' } as ServicePlanEntity;
      const planB = { ...planRow, id: 'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb', name: 'B' } as ServicePlanEntity;

      findAllActiveWithServiceType.mockResolvedValue([planB, planA]);
      calculate.mockReturnValue({ basePrice: 1, marginPercent: 0, marginFixed: 0, totalPrice: 10 });

      const result = await controller.getCheapest(undefined);

      expect(result.id).toBe(planA.id);
    });

    it('forwards serviceTypeId to findAllActiveWithServiceType', async () => {
      findAllActiveWithServiceType.mockResolvedValue([planRow]);
      await controller.getCheapest('22222222-2222-4222-8222-222222222222');
      expect(findAllActiveWithServiceType).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222');
    });

    it('throws NotFoundException when no active plans', async () => {
      findAllActiveWithServiceType.mockResolvedValue([]);
      await expect(controller.getCheapest(undefined)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('currency', () => {
    it('defaults to the tenant default currency and prices in it', async () => {
      customerCurrency.tenantDefaultCurrency.mockReturnValue('CHF');
      currencyPricing.priceMany.mockResolvedValue([{ amount: 11.5, currency: 'CHF', source: 'derived' }]);

      const [offering] = await controller.list(undefined, undefined, undefined);

      expect(currencyPricing.priceMany).toHaveBeenCalledWith(
        'service_plan',
        [{ targetId: planRow.id, eurAmount: 12 }],
        'CHF',
        { allowMissing: true },
      );
      expect(offering).toEqual(expect.objectContaining({ currency: 'CHF', totalPrice: 11.5, totalGross: 13.69 }));
      expect(offering.priceUnavailable).toBeUndefined();
    });

    it('accepts ?currency= case-insensitively and keeps EUR without any rate lookup', async () => {
      const [offering] = await controller.list(undefined, undefined, undefined, 'eur');

      expect(offering).toEqual(expect.objectContaining({ currency: 'EUR', totalPrice: 12, totalGross: 14.28 }));
      expect(currencyPricing.priceMany).not.toHaveBeenCalled();
    });

    it('flags offerings without a price in the currency', async () => {
      currencyPricing.priceMany.mockResolvedValue([null]);

      const [offering] = await controller.list(undefined, undefined, undefined, 'USD');

      expect(offering).toEqual(
        expect.objectContaining({ currency: 'USD', totalPrice: null, totalGross: null, priceUnavailable: true }),
      );
    });

    it('rejects unknown currency codes', async () => {
      await expect(controller.list(undefined, undefined, undefined, 'XYZ')).rejects.toBeInstanceOf(BadRequestException);
      await expect(controller.getCheapest(undefined, 'XYZ')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('cheapest prefers offerings with a price in the currency', async () => {
      const other = { ...planRow, id: '00000000-0000-4000-8000-000000000000', name: 'Basic' } as ServicePlanEntity;

      findAllActiveWithServiceType.mockResolvedValue([other, planRow]);
      currencyPricing.priceMany.mockImplementation(async (_type: string, items: Array<{ targetId: string }>) =>
        items.map((item) => (item.targetId === other.id ? null : { amount: 20, currency: 'USD', source: 'derived' })),
      );

      const result = await controller.getCheapest(undefined, 'USD');

      expect(result.id).toBe(planRow.id);
      expect(result.currency).toBe('USD');
    });
  });
});
