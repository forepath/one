import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { BillingIntervalType, ServicePlanEntity } from '../entities/service-plan.entity';
import { AddonsRepository } from '../repositories/addons.repository';
import { ServicePlanPriceVariantsRepository } from '../repositories/service-plan-price-variants.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../repositories/service-types.repository';
import { AddonChildrenService } from '../services/addon-children.service';
import { AddonModuleRegistryService } from '../services/addon-module-registry.service';
import { AddonService } from '../services/addon.service';
import { CurrencyPricingService } from '../services/currency-pricing.service';
import { CustomerCatalogPricingService } from '../services/customer-catalog-pricing.service';
import { CustomerCurrencyService } from '../services/customer-currency.service';
import { IntegratedStackRegistryService } from '../services/integrated-stack-registry.service';
import { InvoiceTaxContextService } from '../services/invoice-tax-context.service';
import { PlanInfrastructurePriceService } from '../services/plan-infrastructure-price.service';
import { PlanPricingPreviewService } from '../services/plan-pricing-preview.service';
import { PricingService } from '../services/pricing.service';
import { ProviderLocationsService } from '../services/provider-locations.service';
import { ProviderServerTypesService } from '../services/provider-server-types.service';
import { ScriptModuleRegistryService } from '../services/script-module-registry.service';
import { TaxCalculationService } from '../services/tax-calculation.service';
import { TaxPreviewService } from '../services/tax-preview.service';
import { TaxRateConfigService } from '../services/tax-rate-config.service';

import { PricingController } from './pricing.controller';

describe('PricingController', () => {
  const planRow = {
    id: '11111111-1111-4111-8111-111111111111',
    serviceTypeId: '22222222-2222-4222-8222-222222222222',
    name: 'Pro',
    billingIntervalType: BillingIntervalType.MONTH,
    billingIntervalValue: 1,
    billInAdvance: false,
    autoRecalculatePriceDaily: false,
    basePrice: '10',
    marginPercent: '0',
    marginFixed: '0',
    taxCategory: 'standard',
    providerConfigDefaults: { serverType: 'cx11' },
  } as unknown as ServicePlanEntity;
  const authReq = { user: { id: 'user-1', roles: ['user'] } };
  let controller: PricingController;
  let findPlanById: jest.Mock;
  let findServiceTypeById: jest.Mock;
  let calculate: jest.Mock;
  let getServerTypes: jest.Mock;
  let resolveOrderAddonSelection: jest.Mock;
  let customerCurrency: { resolve: jest.Mock; tenantDefaultCurrency: jest.Mock };
  let currencyPricing: { priceMany: jest.Mock };

  beforeEach(async () => {
    findPlanById = jest.fn().mockResolvedValue(planRow);
    findServiceTypeById = jest.fn().mockResolvedValue({
      id: '22222222-2222-4222-8222-222222222222',
      provider: 'hetzner',
      providerDefaults: { HETZNER_API_TOKEN: 'tenant-token' },
    });
    calculate = jest.fn().mockImplementation((plan: ServicePlanEntity, baseOverride?: number) => ({
      basePrice: baseOverride ?? Number(plan.basePrice),
      marginPercent: 0,
      marginFixed: 0,
      totalPrice: baseOverride ?? Number(plan.basePrice),
    }));
    getServerTypes = jest.fn().mockResolvedValue([
      { id: 'cx11', priceMonthly: 4.15 },
      { id: 'cpx11', priceMonthly: 6.49 },
    ]);
    resolveOrderAddonSelection = jest.fn().mockResolvedValue({ compatible: [], incompatible: [] });
    customerCurrency = { resolve: jest.fn().mockResolvedValue('EUR'), tenantDefaultCurrency: jest.fn(() => 'EUR') };
    currencyPricing = { priceMany: jest.fn() };

    const moduleRef = await Test.createTestingModule({
      controllers: [PricingController],
      providers: [
        { provide: ServicePlansRepository, useValue: { findByIdOrThrow: findPlanById } },
        { provide: ServiceTypesRepository, useValue: { findByIdOrThrow: findServiceTypeById } },
        { provide: PricingService, useValue: { calculate } },
        TaxRateConfigService,
        TaxCalculationService,
        { provide: ProviderServerTypesService, useValue: { getServerTypes } },
        {
          provide: InvoiceTaxContextService,
          useValue: {
            resolveForUser: jest.fn().mockResolvedValue({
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
        {
          provide: TaxPreviewService,
          useValue: { preview: jest.fn() },
        },
        {
          provide: AddonService,
          useValue: { resolveOrderAddonSelection, orderProviderSupportsAddons: jest.fn().mockResolvedValue(true) },
        },
        {
          provide: AddonChildrenService,
          useValue: new AddonChildrenService(
            { findByIds: jest.fn().mockResolvedValue([]), findByKey: jest.fn().mockResolvedValue(null) } as never,
            {
              findById: jest.fn().mockResolvedValue(null),
              findByModuleKey: jest.fn().mockResolvedValue([]),
              findIntegrated: jest.fn().mockResolvedValue([]),
            } as never,
            new AddonModuleRegistryService(),
            new ScriptModuleRegistryService(),
            new IntegratedStackRegistryService(),
          ),
        },
        { provide: AddonsRepository, useValue: { findByIds: jest.fn().mockResolvedValue([]) } },
        CustomerCatalogPricingService,
        { provide: ServicePlanPriceVariantsRepository, useValue: { findByPlanId: jest.fn().mockResolvedValue([]) } },
        { provide: ProviderLocationsService, useValue: { getLocations: jest.fn().mockResolvedValue([]) } },
        PlanInfrastructurePriceService,
        PlanPricingPreviewService,
        { provide: DataSource, useValue: { query: jest.fn() } },
        { provide: CurrencyPricingService, useValue: currencyPricing },
        { provide: CustomerCurrencyService, useValue: customerCurrency },
      ],
    }).compile();

    controller = moduleRef.get(PricingController);
  });

  it('returns zeroed preview when planId is missing', async () => {
    const result = await controller.preview({ planId: '' }, authReq as never);

    // Customers never see base price or margins.
    expect(result).toEqual({
      totalPrice: 0,
      taxTotal: 0,
      totalGross: 0,
      taxRate: 0,
      taxCategory: 'standard',
      addonLines: [],
      addonsTotal: 0,
      grandTotal: 0,
      currency: 'EUR',
    });
    expect(findPlanById).not.toHaveBeenCalled();
  });

  it('returns base price and margins to admins only', async () => {
    const result = await controller.preview({ planId: '' }, { user: { id: 'admin-1', roles: ['admin'] } } as never);

    expect(result).toEqual(expect.objectContaining({ basePrice: 0, marginPercent: 0, marginFixed: 0 }));
  });

  it('uses requested server type price when customer server type selection is enabled', async () => {
    findPlanById.mockResolvedValue({
      ...planRow,
      allowCustomerServerTypeSelection: true,
      allowedServerTypes: ['cx11', 'cpx11'],
    });

    const result = await controller.preview(
      {
        planId: planRow.id,
        requestedConfig: { serverType: 'cpx11' },
      },
      authReq as never,
    );

    expect(getServerTypes).toHaveBeenCalledWith('hetzner', { HETZNER_API_TOKEN: 'tenant-token' });
    expect(calculate).toHaveBeenCalledWith(expect.objectContaining({ allowCustomerServerTypeSelection: true }), 6.49);
    expect(result.totalPrice).toBe(6.49);
    expect(result.totalGross).toBeCloseTo(7.72, 2);
    expect(result.taxRate).toBe(19);
    expect(result.taxCategory).toBe('standard');
  });

  it('resolves catalog price from requested provider when customer provider selection is enabled', async () => {
    findPlanById.mockResolvedValue({
      ...planRow,
      allowCustomerServerTypeSelection: true,
      allowCustomerProviderSelection: true,
      allowedServerTypes: ['cx11', 's-1vcpu-1gb'],
      allowedProviders: ['hetzner', 'digital-ocean'],
      providerConfigDefaults: { serverType: 'cx11' },
    });
    findServiceTypeById.mockResolvedValue({
      id: '22222222-2222-4222-8222-222222222222',
      provider: 'hetzner',
      allowedProviders: ['hetzner', 'digital-ocean'],
      providerDefaults: {
        HETZNER_API_TOKEN: 'tenant-token',
        DIGITALOCEAN_API_TOKEN: 'do-token',
      },
    });
    getServerTypes.mockImplementation(async (providerId: string) => {
      if (providerId === 'digital-ocean') {
        return [{ id: 's-1vcpu-1gb', priceMonthly: 6 }];
      }

      return [
        { id: 'cx11', priceMonthly: 4.15 },
        { id: 'cpx11', priceMonthly: 6.49 },
      ];
    });

    const result = await controller.preview(
      {
        planId: planRow.id,
        requestedConfig: { provider: 'digital-ocean', serverType: 's-1vcpu-1gb' },
      },
      authReq as never,
    );

    expect(getServerTypes).toHaveBeenCalledWith('digital-ocean', {
      HETZNER_API_TOKEN: 'tenant-token',
      DIGITALOCEAN_API_TOKEN: 'do-token',
    });
    expect(calculate).toHaveBeenCalledWith(expect.objectContaining({ allowCustomerProviderSelection: true }), 6);
    expect(result.totalPrice).toBe(6);
  });

  it('ignores provisioning default server type when customer selection is disabled', async () => {
    findPlanById.mockResolvedValue({
      ...planRow,
      allowCustomerServerTypeSelection: false,
      providerConfigDefaults: { serverType: 'cpx11' },
    });

    const result = await controller.preview(
      {
        planId: planRow.id,
        requestedConfig: { serverType: 'cpx11' },
      },
      authReq as never,
    );

    expect(getServerTypes).not.toHaveBeenCalled();
    expect(calculate).toHaveBeenCalledWith(
      expect.objectContaining({ allowCustomerServerTypeSelection: false }),
      undefined,
    );
    expect(result.totalPrice).toBe(10);
  });

  it('falls back to plan pricing when server type catalog price is missing', async () => {
    findPlanById.mockResolvedValue({
      ...planRow,
      allowCustomerServerTypeSelection: true,
      allowedServerTypes: ['cx11', 'cpx11'],
    });
    getServerTypes.mockResolvedValue([{ id: 'cx11', priceMonthly: 4.15 }]);

    const result = await controller.preview(
      {
        planId: planRow.id,
        requestedConfig: { serverType: 'unknown-type' },
      },
      authReq as never,
    );

    expect(calculate).toHaveBeenCalledWith(
      expect.objectContaining({ allowCustomerServerTypeSelection: true }),
      undefined,
    );
    expect(result.totalPrice).toBe(10);
    expect(result.totalGross).toBeCloseTo(11.9, 2);
  });

  it('applies reduced tax category from plan', async () => {
    findPlanById.mockResolvedValue({
      ...planRow,
      taxCategory: 'reduced',
      providerConfigDefaults: {},
    });

    const result = await controller.preview({ planId: planRow.id }, authReq as never);

    expect(calculate).toHaveBeenCalledWith(expect.objectContaining({ taxCategory: 'reduced' }), undefined);
    expect(result.taxCategory).toBe('reduced');
    expect(result.taxRate).toBe(7);
    expect(result.totalGross).toBeCloseTo(10.7, 2);
  });

  it('marks incompatible addons invalid and excludes them from totals', async () => {
    findPlanById.mockResolvedValue({
      ...planRow,
      providerConfigDefaults: { allowedAddonIds: ['addon-1', 'addon-2'] },
    });
    resolveOrderAddonSelection.mockResolvedValue({
      compatible: [
        {
          id: 'addon-1',
          name: 'Compatible',
          basePrice: '5',
          priceIntervalType: BillingIntervalType.MONTH,
          priceIntervalValue: 1,
        },
      ],
      incompatible: [
        {
          id: 'addon-2',
          name: 'Incompatible',
          basePrice: '3',
          priceIntervalType: BillingIntervalType.MONTH,
          priceIntervalValue: 1,
        },
      ],
    });

    const result = await controller.preview(
      {
        planId: planRow.id,
        addonIds: ['addon-1', 'addon-2'],
        requestedConfig: { provider: 'digital-ocean' },
      },
      authReq as never,
    );

    expect(result.addonLines).toEqual([
      { addonId: 'addon-1', name: 'Compatible', periodPrice: 5 },
      { addonId: 'addon-2', name: 'Incompatible', periodPrice: 3, invalid: true },
    ]);
    expect(result.addonsTotal).toBe(5);
    expect(result.grandTotal).toBe(15);
  });

  describe('customer currency', () => {
    const addons = {
      compatible: [
        {
          id: 'addon-1',
          name: 'Backup',
          basePrice: '5',
          priceIntervalType: BillingIntervalType.MONTH,
          priceIntervalValue: 1,
        },
      ],
      incompatible: [],
    };

    beforeEach(() => {
      findPlanById.mockResolvedValue({ ...planRow, providerConfigDefaults: { allowedAddonIds: ['addon-1'] } });
      resolveOrderAddonSelection.mockResolvedValue(addons);
    });

    it('keeps EUR customers on the EUR prices without any currency lookup', async () => {
      const result = await controller.preview({ planId: planRow.id, addonIds: ['addon-1'] }, authReq as never);

      expect(result).toEqual(
        expect.objectContaining({ currency: 'EUR', totalPrice: 10, addonsTotal: 5, grandTotal: 15 }),
      );
      expect(result).not.toHaveProperty('priceUnavailable');
      expect(currencyPricing.priceMany).not.toHaveBeenCalled();
    });

    it('prices plan and addons in the customer currency', async () => {
      customerCurrency.resolve.mockResolvedValue('USD');
      currencyPricing.priceMany.mockImplementation(async (type: string) =>
        type === 'service_plan'
          ? [{ amount: 11.5, currency: 'USD', source: 'explicit' }]
          : [{ amount: 5.4, currency: 'USD', source: 'derived' }],
      );

      const result = await controller.preview({ planId: planRow.id, addonIds: ['addon-1'] }, authReq as never);

      expect(customerCurrency.resolve).toHaveBeenCalledWith('user-1');
      expect(currencyPricing.priceMany).toHaveBeenCalledWith(
        'service_plan',
        [{ targetId: planRow.id, eurAmount: 10 }],
        'USD',
        { allowMissing: true },
      );
      expect(result).toEqual(
        expect.objectContaining({
          currency: 'USD',
          totalPrice: 11.5,
          addonLines: [{ addonId: 'addon-1', name: 'Backup', periodPrice: 5.4 }],
          addonsTotal: 5.4,
          grandTotal: 16.9,
        }),
      );
      expect(result).not.toHaveProperty('priceUnavailable');
      expect(result).not.toHaveProperty('basePrice');
    });

    it('flags the preview when a price is not available in the customer currency', async () => {
      customerCurrency.resolve.mockResolvedValue('USD');
      currencyPricing.priceMany.mockImplementation(async (type: string) =>
        type === 'service_plan' ? [{ amount: 11.5, currency: 'USD', source: 'explicit' }] : [null],
      );

      const result = await controller.preview({ planId: planRow.id, addonIds: ['addon-1'] }, authReq as never);

      expect(result).toEqual(
        expect.objectContaining({
          currency: 'USD',
          priceUnavailable: true,
          addonLines: [{ addonId: 'addon-1', name: 'Backup', periodPrice: null, unavailable: true }],
          addonsTotal: 0,
          grandTotal: 11.5,
        }),
      );
    });
  });
});
