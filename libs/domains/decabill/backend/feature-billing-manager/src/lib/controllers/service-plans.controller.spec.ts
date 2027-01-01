import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { DeliveryTermsCode } from '../constants/document-terms.constants';
import { TaxCategory } from '../constants/tax-category.constants';
import { CreateServicePlanDto } from '../dto/create-service-plan.dto';
import { UpdateServicePlanDto } from '../dto/update-service-plan.dto';
import { BillingIntervalType, ServicePlanEntity } from '../entities/service-plan.entity';
import { InventoryArticlesRepository } from '../inventory/repositories/inventory-articles.repository';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { PLAN_PRICE_MIGRATE_ENQUEUE } from '../queue/plan-price-migrate-enqueue.token';
import { AddonsRepository } from '../repositories/addons.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../repositories/service-types.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { AddonChildrenService } from '../services/addon-children.service';
import { AddonModuleRegistryService } from '../services/addon-module-registry.service';
import { AddonService } from '../services/addon.service';
import { BillingDocumentTermsConfigService } from '../services/billing-document-terms-config.service';
import { CatalogPriceViewsService } from '../services/catalog-price-views.service';
import { CatalogPricesService } from '../services/catalog-prices.service';
import { CurrencyPricingService } from '../services/currency-pricing.service';
import { CustomerCatalogPricingService } from '../services/customer-catalog-pricing.service';
import { CustomerCurrencyService } from '../services/customer-currency.service';
import { IntegratedStackRegistryService } from '../services/integrated-stack-registry.service';
import { MeterService } from '../services/meter.service';
import { PlanBaseCurrencyService } from '../services/plan-base-currency.service';
import { PlanOsImageValidationService } from '../services/plan-os-image-validation.service';
import { PricingService } from '../services/pricing.service';
import { ProviderRegistryService } from '../services/provider-registry.service';
import { ScriptModuleRegistryService } from '../services/script-module-registry.service';
import { ScriptService } from '../services/script.service';
import { WithdrawalPolicyService } from '../services/withdrawal-policy.service';
import { OrderHandling } from '../shop/constants/shop.constants';
import { ServicePlanImagesService } from '../shop/services/service-plan-images.service';

import { ServicePlansController } from './service-plans.controller';

describe('ServicePlansController', () => {
  const planPriceMigrateEnqueueStub = {
    enqueueUnit: jest.fn().mockResolvedValue(undefined),
  };
  const catalogPricesStub = { delete: jest.fn(), set: jest.fn() };
  const planImagesStub = { refsFor: jest.fn(async () => new Map()) };
  const basePlanRow: ServicePlanEntity = {
    customerCloudAccountMode: 'prohibited',
    customerDnsAccountMode: 'prohibited',
    customerCloudPricingMode: 'standard',
    id: '11111111-1111-4111-8111-111111111111',
    serviceTypeId: '22222222-2222-4222-8222-222222222222',
    tenantId: 'default',
    name: 'Pro',
    description: 'Desc',
    billingIntervalType: BillingIntervalType.MONTH,
    billingIntervalValue: 1,
    billingDayOfMonth: undefined,
    orderHandling: OrderHandling.INSTANT,
    baseCurrency: 'EUR',
    cancelAtPeriodEnd: true,
    billInAdvance: false,
    autoRecalculatePriceDaily: false,
    minCommitmentDays: 0,
    noticeDays: 0,
    basePrice: '10',
    marginPercent: '0',
    marginFixed: '0',
    providerConfigDefaults: {},
    orderingHighlights: [{ icon: 'star', text: 'Feature A' }],
    allowCustomerLocationSelection: false,
    allowCustomerServerTypeSelection: false,
    allowedServerTypes: [],
    allowCustomerOsImageSelection: false,
    allowedOsImages: [],
    allowCustomerProviderSelection: false,
    allowedProviders: [],
    taxCategory: TaxCategory.STANDARD,
    isActive: true,
    createdAt: new Date('2024-01-01T00:00:00.000Z'),
    updatedAt: new Date('2024-01-02T00:00:00.000Z'),
  };
  const schemaWithRegionEnum = {
    properties: {
      region: { type: 'string', enum: ['fsn1', 'nbg1'] },
    },
  };
  const serviceTypesRepoStub = {
    findByIdOrThrow: jest.fn().mockResolvedValue({
      id: basePlanRow.serviceTypeId,
      provider: 'hetzner',
      allowedProviders: ['hetzner'],
      configSchema: schemaWithRegionEnum,
      disallowStatutoryWithdrawal: false,
    }),
  };
  const providerRegistryStub = {
    getProviders: jest.fn().mockReturnValue([]),
  };
  const scriptServiceStub = {
    assertActiveConfigForPlanDefaults: jest.fn().mockResolvedValue(undefined),
    buildOrderProvisioningOptions: jest.fn().mockResolvedValue([]),
    getOrderFieldsForPlan: jest.fn().mockResolvedValue([]),
  };
  const addonServiceStub = {
    assertAllowedAddonIdsForPlan: jest.fn().mockResolvedValue(undefined),
    providerSupportsAddons: jest.fn().mockReturnValue(true),
    getOrderFieldsForAddon: jest.fn().mockReturnValue([]),
  };
  const addonsRepositoryStub = {
    findByIds: jest.fn().mockResolvedValue([]),
  };
  const subscriptionsRepositoryStub = {
    countByPlanId: jest.fn().mockResolvedValue(0),
    hasFrozenPricing: jest.fn(async () => false),
    freezePricing: jest.fn(),
  };
  const notificationPublisherStub = {
    publishServicePlanAllowedProvidersChanged: jest.fn(),
    publishServicePlanAllowedOsImagesChanged: jest.fn(),
    publishServicePlan: jest.fn(),
  };
  const planOsImageValidationStub = {
    assertPlan: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(() => {
    planPriceMigrateEnqueueStub.enqueueUnit.mockReset();
    planPriceMigrateEnqueueStub.enqueueUnit.mockResolvedValue(undefined);
    serviceTypesRepoStub.findByIdOrThrow.mockReset();
    serviceTypesRepoStub.findByIdOrThrow.mockResolvedValue({
      id: basePlanRow.serviceTypeId,
      provider: 'hetzner',
      allowedProviders: ['hetzner'],
      configSchema: schemaWithRegionEnum,
      disallowStatutoryWithdrawal: false,
    });
    providerRegistryStub.getProviders.mockReset();
    providerRegistryStub.getProviders.mockReturnValue([]);
    scriptServiceStub.assertActiveConfigForPlanDefaults.mockReset();
    scriptServiceStub.assertActiveConfigForPlanDefaults.mockResolvedValue(undefined);
    addonServiceStub.assertAllowedAddonIdsForPlan.mockReset();
    addonServiceStub.assertAllowedAddonIdsForPlan.mockResolvedValue(undefined);
    addonServiceStub.providerSupportsAddons.mockReset();
    addonServiceStub.providerSupportsAddons.mockReturnValue(true);
    addonsRepositoryStub.findByIds.mockReset();
    addonsRepositoryStub.findByIds.mockResolvedValue([]);
    subscriptionsRepositoryStub.countByPlanId.mockReset();
    subscriptionsRepositoryStub.countByPlanId.mockResolvedValue(0);
    notificationPublisherStub.publishServicePlanAllowedProvidersChanged.mockReset();
    notificationPublisherStub.publishServicePlanAllowedOsImagesChanged.mockReset();
    planOsImageValidationStub.assertPlan.mockReset();
    planOsImageValidationStub.assertPlan.mockResolvedValue(undefined);
  });

  const currencyPricingStub = { priceMany: jest.fn() };
  const catalogPriceViewsStub = {
    forTargets: jest.fn(async () => new Map()),
    forTarget: jest.fn(async () => ({ prices: [], currencyPrices: [] })),
    validateInput: jest.fn((_type: unknown, prices: unknown) => prices ?? []),
    save: jest.fn(async () => undefined),
    deleteForTargets: jest.fn(async () => undefined),
  };
  const customerCurrencyStub = {
    resolve: jest.fn().mockResolvedValue('EUR'),
    tenantDefaultCurrency: jest.fn(() => 'EUR'),
  };

  function setupRepositoryMock(mock: Partial<jest.Mocked<ServicePlansRepository>>) {
    return Test.createTestingModule({
      controllers: [ServicePlansController],
      providers: [
        { provide: ServicePlansRepository, useValue: mock },
        { provide: ServiceTypesRepository, useValue: serviceTypesRepoStub },
        { provide: ProviderRegistryService, useValue: providerRegistryStub },
        { provide: ScriptService, useValue: scriptServiceStub },
        { provide: AddonService, useValue: addonServiceStub },
        {
          provide: MeterService,
          useValue: {
            listPlanMeters: jest.fn().mockResolvedValue([]),
            listEffectivePlanMeters: jest.fn().mockResolvedValue([]),
            listAddonMeters: jest.fn().mockResolvedValue([]),
            attachPlanMeter: jest.fn(),
            updatePlanMeter: jest.fn(),
            detachPlanMeter: jest.fn(),
          },
        },
        { provide: AddonsRepository, useValue: addonsRepositoryStub },
        { provide: SubscriptionsRepository, useValue: subscriptionsRepositoryStub },
        { provide: WithdrawalPolicyService, useValue: new WithdrawalPolicyService() },
        { provide: AddonModuleRegistryService, useValue: new AddonModuleRegistryService() },
        {
          provide: AddonChildrenService,
          useValue: new AddonChildrenService(
            addonsRepositoryStub as never,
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
        { provide: BillingNotificationPublisher, useValue: notificationPublisherStub },
        BillingDocumentTermsConfigService,
        { provide: PLAN_PRICE_MIGRATE_ENQUEUE, useValue: planPriceMigrateEnqueueStub },
        { provide: InventoryArticlesRepository, useValue: { findByIds: jest.fn().mockResolvedValue([]) } },
        PricingService,
        CustomerCatalogPricingService,
        { provide: DataSource, useValue: { query: jest.fn().mockResolvedValue([]) } },
        { provide: CurrencyPricingService, useValue: currencyPricingStub },
        { provide: CustomerCurrencyService, useValue: customerCurrencyStub },
        { provide: CatalogPriceViewsService, useValue: catalogPriceViewsStub },
        { provide: CatalogPricesService, useValue: catalogPricesStub },
        { provide: ServicePlanImagesService, useValue: planImagesStub },
        { provide: PlanOsImageValidationService, useValue: planOsImageValidationStub },
        {
          provide: PlanBaseCurrencyService,
          useValue: {
            resolve: jest.fn(async (input: { baseCurrency?: string; basePrice?: string; marginFixed?: string }) => ({
              baseCurrency: input.baseCurrency ?? 'EUR',
              basePrice: input.basePrice,
              marginFixed: input.marginFixed,
              baseCurrencyBasePrice: null,
              baseCurrencyMarginFixed: null,
            })),
            syncManagedPrice: jest.fn(),
          },
        },
      ],
    }).compile();
  }

  it('lists the catalog pictures of the plans', async () => {
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn().mockResolvedValue([basePlanRow]),
      findByIdOrThrow: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const picture = { id: 'img-1', altText: 'Cover', contentType: 'image/png' };

    planImagesStub.refsFor.mockResolvedValueOnce(new Map([[basePlanRow.id, [picture]]]));

    const result = await moduleRef.get(ServicePlansController).list();

    expect(planImagesStub.refsFor).toHaveBeenCalledWith([basePlanRow]);
    expect(result[0].images).toEqual([picture]);
  });

  it('list maps orderingHighlights', async () => {
    const findAll = jest.fn().mockResolvedValue([basePlanRow]);
    const moduleRef = await setupRepositoryMock({
      findAll,
      findByIdOrThrow: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);
    const result = await controller.list();

    expect(result[0].orderingHighlights).toEqual([{ icon: 'star', text: 'Feature A' }]);
    expect(result[0].allowCustomerLocationSelection).toBe(false);
  });

  it('hides base price, margins and plan articles from customers but gives them the final price', async () => {
    const row = {
      ...basePlanRow,
      basePrice: '10',
      marginPercent: '20',
      marginFixed: '1',
      inventoryArticles: [{ articleId: '6f9619ff-8b86-4011-b42d-00c04fc964ff', quantity: 2 }],
    };
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn().mockResolvedValue([row]),
      findByIdOrThrow: jest.fn().mockResolvedValue(row),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);
    const customer = { user: { id: 'user-1', roles: ['user'] } } as never;
    const admin = { user: { id: 'admin-1', roles: ['admin'] } } as never;

    for (const response of [
      (await controller.list(undefined, undefined, undefined, undefined, customer))[0],
      await controller.get(row.id, customer),
    ]) {
      expect(response).not.toHaveProperty('basePrice');
      expect(response).not.toHaveProperty('marginPercent');
      expect(response).not.toHaveProperty('marginFixed');
      expect(response).not.toHaveProperty('inventoryArticles');
      expect(response.customerPrice).toBe(13);
    }

    const forAdmin = await controller.get(row.id, admin);

    expect(forAdmin).toEqual(
      expect.objectContaining({
        basePrice: '10',
        marginPercent: '20',
        marginFixed: '1',
        inventoryArticles: row.inventoryArticles,
        customerPrice: 13,
      }),
    );
    // The static API key has full access.
    expect(await controller.get(row.id, { apiKeyAuthenticated: true } as never)).toHaveProperty('marginPercent', '20');
  });

  it('lists only active plans for customers and all plans for admins', async () => {
    const findAll = jest.fn().mockResolvedValue([basePlanRow]);
    const moduleRef = await setupRepositoryMock({
      findAll,
      findByIdOrThrow: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);
    const customer = { user: { id: 'user-1', roles: ['user'] } } as never;
    const admin = { user: { id: 'admin-1', roles: ['admin'] } } as never;

    await controller.list(5, 0, undefined, undefined, customer);
    expect(findAll).toHaveBeenLastCalledWith(5, 0, undefined, { activeOnly: true });

    await controller.list(5, 0, undefined, undefined, admin);
    expect(findAll).toHaveBeenLastCalledWith(5, 0, undefined, { activeOnly: false });
  });

  it('get answers 404 to customers for a deactivated plan but serves it to admins', async () => {
    const row = { ...basePlanRow, isActive: false };
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn().mockResolvedValue(row),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);
    const customer = { user: { id: 'user-1', roles: ['user'] } } as never;
    const admin = { user: { id: 'admin-1', roles: ['admin'] } } as never;

    await expect(controller.get(row.id, customer)).rejects.toBeInstanceOf(NotFoundException);
    await expect(controller.get(row.id, admin)).resolves.toEqual(expect.objectContaining({ isActive: false }));
  });

  it('gives customers only the preselection keys of providerConfigDefaults', async () => {
    const row = {
      ...basePlanRow,
      providerConfigDefaults: {
        serverType: 'cx22',
        serverTypeByProvider: { hetzner: 'cx22' },
        geographyByProvider: { hetzner: 'fsn1' },
        region: 'fsn1',
        provisioningOptions: [{ type: 'custom', scriptId: 'cfg-1' }],
        scriptId: 'cfg-1',
        allowedAddonIds: ['addon-1'],
      },
    };
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn().mockResolvedValue([row]),
      findByIdOrThrow: jest.fn().mockResolvedValue(row),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);
    const customer = { user: { id: 'user-1', roles: ['user'] } } as never;
    const admin = { user: { id: 'admin-1', roles: ['admin'] } } as never;

    expect((await controller.get(row.id, customer)).providerConfigDefaults).toEqual({
      serverType: 'cx22',
      serverTypeByProvider: { hetzner: 'cx22' },
      geographyByProvider: { hetzner: 'fsn1' },
      region: 'fsn1',
    });
    expect((await controller.get(row.id, admin)).providerConfigDefaults).toEqual(row.providerConfigDefaults);
  });

  it('get maps orderingHighlights', async () => {
    const findByIdOrThrow = jest.fn().mockResolvedValue(basePlanRow);
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow,
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);
    const result = await controller.get('11111111-1111-4111-8111-111111111111');

    expect(result.orderingHighlights).toEqual([{ icon: 'star', text: 'Feature A' }]);
    expect(result.allowCustomerLocationSelection).toBe(false);
  });

  it('create defaults orderingHighlights to empty array', async () => {
    const create = jest
      .fn()
      .mockImplementation((dto: Partial<ServicePlanEntity>) =>
        Promise.resolve({ ...basePlanRow, ...dto, orderingHighlights: dto.orderingHighlights ?? [] }),
      );
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn(),
      create,
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await controller.create({
      serviceTypeId: basePlanRow.serviceTypeId,
      name: 'Basic',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
    } as CreateServicePlanDto);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ orderingHighlights: [], allowCustomerLocationSelection: false }),
    );
  });

  it('create passes orderingHighlights from dto', async () => {
    const highlights = [{ icon: 'check', text: 'Included' }];
    const create = jest
      .fn()
      .mockImplementation((dto: Partial<ServicePlanEntity>) => Promise.resolve({ ...basePlanRow, ...dto }));
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn(),
      create,
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await controller.create({
      serviceTypeId: basePlanRow.serviceTypeId,
      name: 'Basic',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      orderingHighlights: highlights,
    } as CreateServicePlanDto);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ orderingHighlights: highlights }));
  });

  describe('payment and delivery terms', () => {
    const setup = async (existing: Partial<ServicePlanEntity> = {}) => {
      const create = jest
        .fn()
        .mockImplementation((dto: Partial<ServicePlanEntity>) => Promise.resolve({ ...basePlanRow, ...dto }));
      const update = jest
        .fn()
        .mockImplementation((_id: string, dto: Partial<ServicePlanEntity>) =>
          Promise.resolve({ ...basePlanRow, ...existing, ...dto }),
        );
      const moduleRef = await setupRepositoryMock({
        findAll: jest.fn(),
        findByIdOrThrow: jest.fn().mockResolvedValue({ ...basePlanRow, ...existing }),
        create,
        update,
        delete: jest.fn(),
      });

      return { controller: moduleRef.get(ServicePlansController), create, update };
    };

    it('create stores normalized overrides and returns effective terms', async () => {
      const { controller, create } = await setup();
      const result = await controller.create({
        serviceTypeId: basePlanRow.serviceTypeId,
        name: 'Basic',
        billingIntervalType: BillingIntervalType.MONTH,
        billingIntervalValue: 1,
        paymentDueDays: 0,
        deliveryTermsCode: DeliveryTermsCode.CUSTOM,
        deliveryTermsPlace: 'dropped',
        deliveryTermsText: ' Online access\u0000 ',
      } as CreateServicePlanDto);

      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          paymentDueDays: 0,
          deliveryTermsCode: DeliveryTermsCode.CUSTOM,
          deliveryTermsPlace: null,
          deliveryTermsText: 'Online access',
        }),
      );
      expect(result.effectiveDocumentTerms).toEqual({
        paymentDueDays: 0,
        deliveryTermsCode: DeliveryTermsCode.CUSTOM,
        deliveryTermsPlace: null,
        deliveryTermsText: 'Online access',
      });
    });

    it('create without terms inherits the global default', async () => {
      const { controller, create } = await setup();
      const result = await controller.create({
        serviceTypeId: basePlanRow.serviceTypeId,
        name: 'Basic',
        billingIntervalType: BillingIntervalType.MONTH,
        billingIntervalValue: 1,
      } as CreateServicePlanDto);

      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ paymentDueDays: null, deliveryTermsCode: null, deliveryTermsText: null }),
      );
      expect(result.paymentDueDays).toBeNull();
      expect(result.effectiveDocumentTerms.paymentDueDays).toBe(14);
    });

    it('create rejects CUSTOM delivery terms without text', async () => {
      const { controller, create } = await setup();

      await expect(
        controller.create({
          serviceTypeId: basePlanRow.serviceTypeId,
          name: 'Basic',
          billingIntervalType: BillingIntervalType.MONTH,
          billingIntervalValue: 1,
          deliveryTermsCode: DeliveryTermsCode.CUSTOM,
        } as CreateServicePlanDto),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(create).not.toHaveBeenCalled();
    });

    it('update leaves terms untouched when omitted', async () => {
      const { controller, update } = await setup({ paymentDueDays: 30, deliveryTermsCode: DeliveryTermsCode.DAP });

      await controller.update('11111111-1111-4111-8111-111111111111', { name: 'Renamed' } as UpdateServicePlanDto);

      const patch = update.mock.calls[0][1] as Partial<ServicePlanEntity>;

      expect('paymentDueDays' in patch).toBe(false);
      expect('deliveryTermsCode' in patch).toBe(false);
    });

    it('update merges a partial delivery change with the stored code', async () => {
      const { controller, update } = await setup({
        deliveryTermsCode: DeliveryTermsCode.DAP,
        deliveryTermsPlace: 'Berlin',
      });

      await controller.update('11111111-1111-4111-8111-111111111111', {
        deliveryTermsPlace: 'Hamburg',
      } as UpdateServicePlanDto);

      expect(update.mock.calls[0][1]).toEqual(
        expect.objectContaining({
          deliveryTermsCode: DeliveryTermsCode.DAP,
          deliveryTermsPlace: 'Hamburg',
          deliveryTermsText: null,
        }),
      );
    });

    it('update clears overrides with null', async () => {
      const { controller, update } = await setup({ paymentDueDays: 30, deliveryTermsCode: DeliveryTermsCode.DAP });

      await controller.update('11111111-1111-4111-8111-111111111111', {
        paymentDueDays: null,
        deliveryTermsCode: null,
      } as UpdateServicePlanDto);

      expect(update.mock.calls[0][1]).toEqual(
        expect.objectContaining({
          paymentDueDays: null,
          deliveryTermsCode: null,
          deliveryTermsPlace: null,
          deliveryTermsText: null,
        }),
      );
    });
  });

  it('update refuses switching a plan with subscriptions between one time and a recurring interval', async () => {
    const update = jest.fn().mockResolvedValue(basePlanRow);
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn().mockResolvedValue(basePlanRow),
      create: jest.fn(),
      update,
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);
    const toOnce = { billingIntervalType: BillingIntervalType.ONCE } as UpdateServicePlanDto;

    subscriptionsRepositoryStub.countByPlanId.mockResolvedValue(2);
    await expect(controller.update('11111111-1111-4111-8111-111111111111', toOnce)).rejects.toThrow(
      'cannot switch between a one-time and a recurring interval',
    );
    expect(update).not.toHaveBeenCalled();

    // Recurring to recurring stays allowed; so does any switch while the plan has no subscriptions.
    await controller.update('11111111-1111-4111-8111-111111111111', {
      billingIntervalType: BillingIntervalType.YEAR,
    } as UpdateServicePlanDto);
    subscriptionsRepositoryStub.countByPlanId.mockResolvedValue(0);
    await controller.update('11111111-1111-4111-8111-111111111111', toOnce);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('update omits orderingHighlights when dto does not include it', async () => {
    const update = jest.fn().mockResolvedValue(basePlanRow);
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn().mockResolvedValue(basePlanRow),
      create: jest.fn(),
      update,
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await controller.update('11111111-1111-4111-8111-111111111111', { name: 'Renamed' } as UpdateServicePlanDto);
    expect(update).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
      expect.not.objectContaining({ orderingHighlights: expect.anything() }),
    );
    expect(update.mock.calls[0][1]).toEqual(expect.objectContaining({ name: 'Renamed' }));
    expect(scriptServiceStub.assertActiveConfigForPlanDefaults).not.toHaveBeenCalled();
  });

  it('update validates provisioning options only when providerConfigDefaults are sent', async () => {
    const update = jest.fn().mockResolvedValue(basePlanRow);
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn().mockResolvedValue({
        ...basePlanRow,
        providerConfigDefaults: { service: 'agenstra-manager', region: 'fsn1' },
      }),
      create: jest.fn(),
      update,
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await controller.update('11111111-1111-4111-8111-111111111111', { name: 'Renamed' } as UpdateServicePlanDto);

    expect(scriptServiceStub.assertActiveConfigForPlanDefaults).not.toHaveBeenCalled();
  });

  it('update passes orderingHighlights when dto includes it', async () => {
    const update = jest.fn().mockResolvedValue({ ...basePlanRow, orderingHighlights: [] });
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn().mockResolvedValue(basePlanRow),
      create: jest.fn(),
      update,
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await controller.update('11111111-1111-4111-8111-111111111111', { orderingHighlights: [] } as UpdateServicePlanDto);
    expect(update).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
      expect.objectContaining({ orderingHighlights: [] }),
    );
  });

  it('create rejects allowCustomerLocationSelection when schema has no geography enum', async () => {
    providerRegistryStub.getProviders.mockReturnValueOnce([]);
    serviceTypesRepoStub.findByIdOrThrow.mockResolvedValueOnce({
      id: basePlanRow.serviceTypeId,
      provider: 'hetzner',
      configSchema: { properties: {} },
    });
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await expect(
      controller.create({
        serviceTypeId: basePlanRow.serviceTypeId,
        name: 'Basic',
        billingIntervalType: BillingIntervalType.MONTH,
        billingIntervalValue: 1,
        allowCustomerLocationSelection: true,
      } as CreateServicePlanDto),
    ).rejects.toThrow(BadRequestException);
  });

  it('create passes allowCustomerLocationSelection when schema supports region enum', async () => {
    serviceTypesRepoStub.findByIdOrThrow.mockResolvedValueOnce({
      id: basePlanRow.serviceTypeId,
      configSchema: schemaWithRegionEnum,
    });
    const create = jest
      .fn()
      .mockImplementation((dto: Partial<ServicePlanEntity>) => Promise.resolve({ ...basePlanRow, ...dto }));
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn(),
      create,
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await controller.create({
      serviceTypeId: basePlanRow.serviceTypeId,
      name: 'Basic',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      allowCustomerLocationSelection: true,
    } as CreateServicePlanDto);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ allowCustomerLocationSelection: true }));
  });

  it('create passes allowCustomerLocationSelection when service type configSchema is empty but provider registry has geography enum', async () => {
    serviceTypesRepoStub.findByIdOrThrow.mockResolvedValueOnce({
      id: basePlanRow.serviceTypeId,
      provider: 'hetzner',
      configSchema: {},
    });
    providerRegistryStub.getProviders.mockReturnValueOnce([
      {
        id: 'hetzner',
        displayName: 'Hetzner',
        configSchema: {
          properties: {
            location: { type: 'string', enum: ['fsn1', 'nbg1'] },
          },
        },
      },
    ]);
    const create = jest
      .fn()
      .mockImplementation((dto: Partial<ServicePlanEntity>) => Promise.resolve({ ...basePlanRow, ...dto }));
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn(),
      create,
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await controller.create({
      serviceTypeId: basePlanRow.serviceTypeId,
      name: 'Basic',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      allowCustomerLocationSelection: true,
    } as CreateServicePlanDto);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ allowCustomerLocationSelection: true }));
  });

  it('create validates custom script in current tenant', async () => {
    const create = jest
      .fn()
      .mockImplementation((dto: Partial<ServicePlanEntity>) => Promise.resolve({ ...basePlanRow, ...dto }));
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn(),
      create,
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);
    const providerConfigDefaults = {
      provisioningOptions: [{ type: 'custom', scriptId: '33333333-3333-4333-8333-333333333333' }],
      region: 'fsn1',
      serverType: 'cx23',
    };

    await controller.create({
      serviceTypeId: basePlanRow.serviceTypeId,
      name: 'Custom plan',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      providerConfigDefaults,
    } as CreateServicePlanDto);

    expect(scriptServiceStub.assertActiveConfigForPlanDefaults).toHaveBeenCalledWith(
      basePlanRow.serviceTypeId,
      expect.objectContaining({
        provisioningOptions: [{ type: 'custom', scriptId: '33333333-3333-4333-8333-333333333333' }],
        service: 'custom',
        scriptId: '33333333-3333-4333-8333-333333333333',
      }),
    );
  });

  it('create promotes legacy service-only providerConfigDefaults for API clients', async () => {
    const create = jest
      .fn()
      .mockImplementation((dto: Partial<ServicePlanEntity>) => Promise.resolve({ ...basePlanRow, ...dto }));
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn(),
      create,
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await controller.create({
      serviceTypeId: basePlanRow.serviceTypeId,
      name: 'Legacy manager plan',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      providerConfigDefaults: {
        service: 'agenstra-manager',
        region: 'fsn1',
        serverType: 'cx23',
      },
    } as CreateServicePlanDto);

    expect(scriptServiceStub.assertActiveConfigForPlanDefaults).toHaveBeenCalledWith(
      basePlanRow.serviceTypeId,
      expect.objectContaining({
        provisioningOptions: [{ type: 'integrated', service: 'agenstra-manager' }],
        service: 'agenstra-manager',
      }),
    );
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        providerConfigDefaults: expect.objectContaining({
          provisioningOptions: [{ type: 'integrated', service: 'agenstra-manager' }],
          service: 'agenstra-manager',
        }),
      }),
    );
  });

  it('update promotes legacy service-only providerConfigDefaults for API clients', async () => {
    const update = jest.fn().mockResolvedValue(basePlanRow);
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn().mockResolvedValue(basePlanRow),
      create: jest.fn(),
      update,
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await controller.update('11111111-1111-4111-8111-111111111111', {
      providerConfigDefaults: {
        service: 'agenstra-manager',
        region: 'fsn1',
        serverType: 'cx23',
      },
    } as UpdateServicePlanDto);

    expect(update).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
      expect.objectContaining({
        providerConfigDefaults: expect.objectContaining({
          provisioningOptions: [{ type: 'integrated', service: 'agenstra-manager' }],
          service: 'agenstra-manager',
        }),
      }),
    );
  });

  it('lists order provisioning options for a plan', async () => {
    const options = [
      {
        optionKey: 'integrated:agenstra-controller',
        type: 'integrated',
        service: 'agenstra-controller',
        label: 'Agenstra Controller',
      },
    ];

    scriptServiceStub.buildOrderProvisioningOptions.mockResolvedValue(options);
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn().mockResolvedValue(basePlanRow),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await expect(controller.listOrderProvisioningOptions(basePlanRow.id)).resolves.toEqual(options);
    expect(scriptServiceStub.buildOrderProvisioningOptions).toHaveBeenCalledWith({});
  });

  it('returns plan-scoped cloud init order fields', async () => {
    const orderFields = [{ key: 'API_KEY', label: 'API Key', required: true, hasDefault: false }];

    scriptServiceStub.getOrderFieldsForPlan.mockResolvedValue(orderFields);
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn().mockResolvedValue(basePlanRow),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await expect(
      controller.getScriptOrderFields(basePlanRow.id, '33333333-3333-4333-8333-333333333333'),
    ).resolves.toEqual(orderFields);
    expect(scriptServiceStub.getOrderFieldsForPlan).toHaveBeenCalledWith(
      basePlanRow.id,
      '33333333-3333-4333-8333-333333333333',
    );
  });

  it('create rejects allowCustomerProviderSelection with a single provider', async () => {
    serviceTypesRepoStub.findByIdOrThrow.mockResolvedValueOnce({
      id: basePlanRow.serviceTypeId,
      provider: 'hetzner',
      allowedProviders: ['hetzner', 'digital-ocean'],
      configSchema: schemaWithRegionEnum,
      disallowStatutoryWithdrawal: false,
    });
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await expect(
      controller.create({
        serviceTypeId: basePlanRow.serviceTypeId,
        name: 'Basic',
        billingIntervalType: BillingIntervalType.MONTH,
        billingIntervalValue: 1,
        allowCustomerProviderSelection: true,
        allowedProviders: ['hetzner'],
      } as CreateServicePlanDto),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('create rejects allowCustomerProviderSelection when service type has fewer than two providers', async () => {
    serviceTypesRepoStub.findByIdOrThrow.mockResolvedValueOnce({
      id: basePlanRow.serviceTypeId,
      provider: 'hetzner',
      allowedProviders: ['hetzner'],
      configSchema: schemaWithRegionEnum,
      disallowStatutoryWithdrawal: false,
    });
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await expect(
      controller.create({
        serviceTypeId: basePlanRow.serviceTypeId,
        name: 'Basic',
        billingIntervalType: BillingIntervalType.MONTH,
        billingIntervalValue: 1,
        allowCustomerProviderSelection: true,
        allowedProviders: ['hetzner', 'digital-ocean'],
      } as CreateServicePlanDto),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('create passes allowCustomerProviderSelection with at least two providers', async () => {
    const serviceType = {
      id: basePlanRow.serviceTypeId,
      provider: 'hetzner',
      allowedProviders: ['hetzner', 'digital-ocean'],
      configSchema: schemaWithRegionEnum,
      disallowStatutoryWithdrawal: false,
    };

    // Read for the kind, the default add-ons and the providers.
    for (let i = 0; i < 3; i++) serviceTypesRepoStub.findByIdOrThrow.mockResolvedValueOnce(serviceType);

    const create = jest
      .fn()
      .mockImplementation((dto: Partial<ServicePlanEntity>) => Promise.resolve({ ...basePlanRow, ...dto }));
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn(),
      create,
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await controller.create({
      serviceTypeId: basePlanRow.serviceTypeId,
      name: 'Basic',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      allowCustomerProviderSelection: true,
      allowedProviders: ['hetzner', 'digital-ocean'],
    } as CreateServicePlanDto);

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        allowCustomerProviderSelection: true,
        allowedProviders: ['hetzner', 'digital-ocean'],
      }),
    );
  });

  it('create with null serviceTypeId stores null and skips provider asserts', async () => {
    const create = jest.fn().mockImplementation((dto: Partial<ServicePlanEntity>) =>
      Promise.resolve({
        ...basePlanRow,
        ...dto,
        serviceTypeId: dto.serviceTypeId ?? null,
      }),
    );
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn(),
      create,
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);
    const result = await controller.create({
      serviceTypeId: null,
      name: 'Billing only',
      billingIntervalType: BillingIntervalType.MONTH,
      billingIntervalValue: 1,
      basePrice: '25',
    } as CreateServicePlanDto);

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        serviceTypeId: null,
        providerConfigDefaults: {},
        allowCustomerLocationSelection: false,
        allowCustomerServerTypeSelection: false,
        allowCustomerProviderSelection: false,
        allowedProviders: [],
        autoRecalculatePriceDaily: false,
      }),
    );
    expect(scriptServiceStub.assertActiveConfigForPlanDefaults).not.toHaveBeenCalled();
    expect(addonServiceStub.assertAllowedAddonIdsForPlan).not.toHaveBeenCalled();
    expect(serviceTypesRepoStub.findByIdOrThrow).not.toHaveBeenCalled();
    expect(result.serviceTypeId).toBeNull();
  });

  it('create with null serviceTypeId rejects location selection', async () => {
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await expect(
      controller.create({
        serviceTypeId: null,
        name: 'Billing only',
        billingIntervalType: BillingIntervalType.MONTH,
        billingIntervalValue: 1,
        allowCustomerLocationSelection: true,
      } as CreateServicePlanDto),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('get maps null serviceTypeId as null', async () => {
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn().mockResolvedValue({ ...basePlanRow, serviceTypeId: null }),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);
    const result = await controller.get(basePlanRow.id);

    expect(result.serviceTypeId).toBeNull();
    expect(serviceTypesRepoStub.findByIdOrThrow).not.toHaveBeenCalled();
  });

  it('listOrderProvisioningOptions returns empty for none plans', async () => {
    scriptServiceStub.buildOrderProvisioningOptions.mockClear();
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn().mockResolvedValue({ ...basePlanRow, serviceTypeId: null }),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);

    await expect(controller.listOrderProvisioningOptions(basePlanRow.id)).resolves.toEqual([]);
    expect(scriptServiceStub.buildOrderProvisioningOptions).not.toHaveBeenCalled();
  });

  it('remove blocks delete when subscriptions reference the plan', async () => {
    const deleteFn = jest.fn();

    subscriptionsRepositoryStub.countByPlanId.mockResolvedValue(2);
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn().mockResolvedValue(basePlanRow),
      create: jest.fn(),
      update: jest.fn(),
      delete: deleteFn,
    });
    const controller = moduleRef.get(ServicePlansController);

    await expect(controller.remove(basePlanRow.id)).rejects.toBeInstanceOf(BadRequestException);
    expect(deleteFn).not.toHaveBeenCalled();
  });

  it('remove deletes when no subscriptions reference the plan', async () => {
    const deleteFn = jest.fn().mockResolvedValue(undefined);
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn().mockResolvedValue(basePlanRow),
      create: jest.fn(),
      update: jest.fn(),
      delete: deleteFn,
    });
    const controller = moduleRef.get(ServicePlansController);

    await expect(controller.remove(basePlanRow.id)).resolves.toBeUndefined();
    expect(deleteFn).toHaveBeenCalledWith(basePlanRow.id);
  });

  describe('currency prices', () => {
    const views = {
      prices: [{ currency: 'USD', amount: 15 }],
      currencyPrices: [
        { currency: 'GBP', amount: 11.5, source: 'derived', rate: 0.85, rateDate: '2026-12-02' },
        { currency: 'USD', amount: 15, source: 'explicit' },
      ],
    };

    beforeEach(() => {
      catalogPriceViewsStub.forTargets.mockReset();
      catalogPriceViewsStub.forTargets.mockImplementation(async () => new Map([[basePlanRow.id, views]]));
      catalogPriceViewsStub.forTarget.mockReset();
      catalogPriceViewsStub.forTarget.mockResolvedValue({ prices: [], currencyPrices: [] });
      catalogPriceViewsStub.validateInput.mockClear();
      catalogPriceViewsStub.save.mockClear();
      catalogPriceViewsStub.deleteForTargets.mockClear();
    });

    it('adds explicit and effective currency prices for admins only (customer price as EUR base)', async () => {
      const moduleRef = await setupRepositoryMock({
        findAll: jest.fn().mockResolvedValue([basePlanRow]),
        findByIdOrThrow: jest.fn().mockResolvedValue(basePlanRow),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      });
      const controller = moduleRef.get(ServicePlansController);
      const admin = { user: { id: 'admin-1', roles: ['admin'] } } as never;
      const customer = { user: { id: 'user-1', roles: ['user'] } } as never;
      const [listed] = await controller.list(undefined, undefined, undefined, undefined, admin);

      expect(listed).toEqual(expect.objectContaining(views));
      expect(catalogPriceViewsStub.forTargets).toHaveBeenCalledWith('service_plan', [
        { targetId: basePlanRow.id, eurAmount: 10 },
      ]);

      const forCustomer = await controller.get(basePlanRow.id, customer);

      expect(forCustomer).not.toHaveProperty('prices');
      expect(forCustomer).not.toHaveProperty('currencyPrices');
    });

    it('create validates the prices before the plan is stored and saves them afterwards', async () => {
      const order: string[] = [];
      const create = jest.fn(async (dto: Partial<ServicePlanEntity>) => {
        order.push('create');

        return { ...basePlanRow, ...dto };
      });

      catalogPriceViewsStub.validateInput.mockImplementationOnce((_type: unknown, prices: unknown) => {
        order.push('validate');

        return prices ?? [];
      });
      catalogPriceViewsStub.save.mockImplementationOnce(async () => {
        order.push('save');
      });

      const moduleRef = await setupRepositoryMock({
        findAll: jest.fn(),
        findByIdOrThrow: jest.fn(),
        create,
        update: jest.fn(),
        delete: jest.fn(),
      });
      const controller = moduleRef.get(ServicePlansController);
      const prices = [{ currency: 'USD', amount: 15 }];

      await controller.create({
        serviceTypeId: basePlanRow.serviceTypeId,
        name: 'Basic',
        billingIntervalType: BillingIntervalType.MONTH,
        billingIntervalValue: 1,
        prices,
      } as CreateServicePlanDto);

      expect(order).toEqual(['validate', 'create', 'save']);
      expect(catalogPriceViewsStub.save).toHaveBeenCalledWith('service_plan', basePlanRow.id, prices, 'EUR');
    });

    it('create rejects invalid prices without storing the plan', async () => {
      const create = jest.fn();

      catalogPriceViewsStub.validateInput.mockImplementationOnce(() => {
        throw new BadRequestException('Unknown currency XXX');
      });

      const moduleRef = await setupRepositoryMock({
        findAll: jest.fn(),
        findByIdOrThrow: jest.fn(),
        create,
        update: jest.fn(),
        delete: jest.fn(),
      });
      const controller = moduleRef.get(ServicePlansController);

      await expect(
        controller.create({
          serviceTypeId: basePlanRow.serviceTypeId,
          name: 'Basic',
          billingIntervalType: BillingIntervalType.MONTH,
          billingIntervalValue: 1,
          prices: [{ currency: 'XXX', amount: 1 }],
        } as CreateServicePlanDto),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(create).not.toHaveBeenCalled();
    });

    it('update with changed currency prices and migrateExistingSubscriptions enqueues a migration', async () => {
      catalogPriceViewsStub.forTarget.mockResolvedValue({
        prices: [{ currency: 'USD', amount: 12 }],
        currencyPrices: [],
      });

      const moduleRef = await setupRepositoryMock({
        findAll: jest.fn(),
        findByIdOrThrow: jest.fn().mockResolvedValue(basePlanRow),
        create: jest.fn(),
        update: jest.fn().mockResolvedValue(basePlanRow),
        delete: jest.fn(),
      });
      const controller = moduleRef.get(ServicePlansController);

      await controller.update(basePlanRow.id, {
        prices: [{ currency: 'USD', amount: 15 }],
        migrateExistingSubscriptions: true,
      } as UpdateServicePlanDto);

      expect(catalogPriceViewsStub.save).toHaveBeenCalledWith(
        'service_plan',
        basePlanRow.id,
        [{ currency: 'USD', amount: 15 }],
        'EUR',
      );
      expect(planPriceMigrateEnqueueStub.enqueueUnit).toHaveBeenCalledTimes(1);
    });

    it('update with unchanged currency prices does not migrate; omitted prices stay untouched', async () => {
      catalogPriceViewsStub.forTarget.mockResolvedValue({
        prices: [{ currency: 'USD', amount: 15 }],
        currencyPrices: [],
      });

      const moduleRef = await setupRepositoryMock({
        findAll: jest.fn(),
        findByIdOrThrow: jest.fn().mockResolvedValue(basePlanRow),
        create: jest.fn(),
        update: jest.fn().mockResolvedValue(basePlanRow),
        delete: jest.fn(),
      });
      const controller = moduleRef.get(ServicePlansController);

      await controller.update(basePlanRow.id, {
        prices: [{ currency: 'USD', amount: 15 }],
        migrateExistingSubscriptions: true,
      } as UpdateServicePlanDto);
      expect(planPriceMigrateEnqueueStub.enqueueUnit).not.toHaveBeenCalled();

      catalogPriceViewsStub.forTarget.mockClear();
      await controller.update(basePlanRow.id, { name: 'Renamed' } as UpdateServicePlanDto);
      expect(catalogPriceViewsStub.forTarget).not.toHaveBeenCalled();
      expect(catalogPriceViewsStub.save).toHaveBeenLastCalledWith('service_plan', basePlanRow.id, undefined, 'EUR');
    });

    it('existing subscriptions keep their price unless they are migrated', async () => {
      const moduleRef = await setupRepositoryMock({
        findAll: jest.fn(),
        findByIdOrThrow: jest.fn().mockResolvedValue({ ...basePlanRow, basePrice: '10', marginPercent: '5' }),
        create: jest.fn(),
        update: jest.fn().mockResolvedValue(basePlanRow),
        delete: jest.fn(),
      });
      const controller = moduleRef.get(ServicePlansController);

      subscriptionsRepositoryStub.freezePricing.mockClear();
      planPriceMigrateEnqueueStub.enqueueUnit.mockClear();
      await controller.update(basePlanRow.id, { name: 'Renamed' } as UpdateServicePlanDto);
      expect(subscriptionsRepositoryStub.freezePricing).not.toHaveBeenCalled();

      await controller.update(basePlanRow.id, { basePrice: '20' } as UpdateServicePlanDto);
      expect(subscriptionsRepositoryStub.freezePricing).toHaveBeenCalledWith(
        basePlanRow.id,
        expect.objectContaining({ basePrice: '10', marginPercent: '5' }),
      );
      expect(planPriceMigrateEnqueueStub.enqueueUnit).not.toHaveBeenCalled();

      // Moves subscriptions with earlier terms later on, without another price change.
      subscriptionsRepositoryStub.hasFrozenPricing.mockResolvedValueOnce(true);
      await controller.update(basePlanRow.id, { migrateExistingSubscriptions: true } as UpdateServicePlanDto);
      expect(planPriceMigrateEnqueueStub.enqueueUnit).toHaveBeenCalledTimes(1);
    });

    it('remove deletes the plan prices and the prices of its meter overrides', async () => {
      const moduleRef = await setupRepositoryMock({
        findAll: jest.fn(),
        findByIdOrThrow: jest.fn().mockResolvedValue(basePlanRow),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn().mockResolvedValue(undefined),
      });
      const controller = moduleRef.get(ServicePlansController);

      (moduleRef.get(MeterService).listPlanMeters as jest.Mock).mockResolvedValueOnce([
        { attachmentId: 'link-1', meterId: 'meter-1' },
      ]);

      await controller.remove(basePlanRow.id);

      expect(catalogPriceViewsStub.deleteForTargets).toHaveBeenCalledWith('service_plan', [basePlanRow.id]);
      expect(catalogPriceViewsStub.deleteForTargets).toHaveBeenCalledWith('service_plan_meter', ['link-1']);
    });
  });

  it('listOrderAddons filters by provider query param', async () => {
    const planWithAddons = {
      ...basePlanRow,
      providerConfigDefaults: { allowedAddonIds: ['addon-1', 'addon-2'] },
    };

    addonsRepositoryStub.findByIds.mockResolvedValue([
      {
        id: 'addon-1',
        key: 'hetzner-only',
        name: 'Hetzner only',
        isActive: true,
        compatibleProviders: ['hetzner'],
        implementationType: 'module',
        basePrice: '5',
        priceIntervalType: BillingIntervalType.MONTH,
        priceIntervalValue: 1,
      },
      {
        id: 'addon-2',
        key: 'do-only',
        name: 'DO only',
        isActive: true,
        compatibleProviders: ['digital-ocean'],
        compatibleOsImages: ['ubuntu>=24.04'],
        implementationType: 'module',
        basePrice: '3',
        priceIntervalType: BillingIntervalType.MONTH,
        priceIntervalValue: 1,
      },
    ]);
    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn().mockResolvedValue(planWithAddons),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);
    const result = await controller.listOrderAddons(planWithAddons.id, 'digital-ocean');

    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('addon-2');
    expect(result[0].compatibleProviders).toEqual(['digital-ocean']);
    expect(result[0].compatibleOsImages).toEqual(['ubuntu>=24.04']);
  });

  it('listOrderAddons returns child addons and marks implied mandatory children as onlyAsChild', async () => {
    const planWithAddons = {
      ...basePlanRow,
      providerConfigDefaults: { allowedAddonIds: ['addon-parent'] },
    };
    const rows = new Map(
      [
        {
          id: 'addon-parent',
          key: 'parent',
          name: 'Parent',
          childAddonIds: ['addon-child'],
          mandatoryChildAddonIds: ['addon-child'],
        },
        { id: 'addon-child', key: 'child', name: 'Child', childAddonIds: [], mandatoryChildAddonIds: [] },
      ].map((row) => [
        row.id,
        {
          ...row,
          isActive: true,
          compatibleProviders: [],
          implementationType: 'script',
          basePrice: '1',
          priceIntervalType: BillingIntervalType.MONTH,
          priceIntervalValue: 1,
        },
      ]),
    );

    addonsRepositoryStub.findByIds.mockImplementation(async (ids: string[]) =>
      ids.map((id) => rows.get(id)).filter(Boolean),
    );

    const moduleRef = await setupRepositoryMock({
      findAll: jest.fn(),
      findByIdOrThrow: jest.fn().mockResolvedValue(planWithAddons),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    });
    const controller = moduleRef.get(ServicePlansController);
    const result = await controller.listOrderAddons(planWithAddons.id, 'hetzner');

    addonsRepositoryStub.findByIds.mockReset();
    addonsRepositoryStub.findByIds.mockResolvedValue([]);

    expect(result.map((option) => option.id)).toEqual(['addon-parent', 'addon-child']);
    expect(result[0].childAddons).toEqual([{ addonId: 'addon-child', mandatory: true }]);
    expect(result[0].onlyAsChild).toBeUndefined();
    expect(result[1].onlyAsChild).toBe(true);
  });

  describe('OS image selection', () => {
    const planId = '11111111-1111-4111-8111-111111111111';
    const createDto = (extra: Partial<CreateServicePlanDto> = {}) =>
      ({
        serviceTypeId: basePlanRow.serviceTypeId,
        name: 'Basic',
        billingIntervalType: BillingIntervalType.MONTH,
        billingIntervalValue: 1,
        ...extra,
      }) as CreateServicePlanDto;
    const setupCreate = async () => {
      const create = jest
        .fn()
        .mockImplementation((dto: Partial<ServicePlanEntity>) => Promise.resolve({ ...basePlanRow, ...dto }));
      const moduleRef = await setupRepositoryMock({
        findAll: jest.fn(),
        findByIdOrThrow: jest.fn(),
        create,
        update: jest.fn(),
        delete: jest.fn(),
      });

      return { create, controller: moduleRef.get(ServicePlansController) };
    };
    const setupUpdate = async (existing: Partial<ServicePlanEntity>) => {
      const stored = { ...basePlanRow, ...existing };
      const update = jest
        .fn()
        .mockImplementation((_id: string, dto: Partial<ServicePlanEntity>) => Promise.resolve({ ...stored, ...dto }));
      const moduleRef = await setupRepositoryMock({
        findAll: jest.fn(),
        findByIdOrThrow: jest.fn().mockResolvedValue(stored),
        create: jest.fn(),
        update,
        delete: jest.fn(),
      });

      return { update, controller: moduleRef.get(ServicePlansController) };
    };

    it('create persists the flag with the normalized allow-list and maps both in the response', async () => {
      const { create, controller } = await setupCreate();
      const result = await controller.create(
        createDto({
          allowCustomerOsImageSelection: true,
          allowedOsImages: [' Ubuntu-26.04 ', 'ubuntu-26.04', 'debian-12'],
        }),
      );

      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          allowCustomerOsImageSelection: true,
          allowedOsImages: ['ubuntu-26.04', 'debian-12'],
        }),
      );
      expect(result.allowCustomerOsImageSelection).toBe(true);
      expect(result.allowedOsImages).toEqual(['ubuntu-26.04', 'debian-12']);
    });

    it('create drops the allow-list when the flag is off and does not publish the OS image event', async () => {
      const { create, controller } = await setupCreate();

      await controller.create(createDto({ allowedOsImages: ['ubuntu-26.04'] }));

      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({ allowCustomerOsImageSelection: false, allowedOsImages: [] }),
      );
      expect(notificationPublisherStub.publishServicePlanAllowedOsImagesChanged).not.toHaveBeenCalled();
    });

    it('create rejects allow-list entries that are not canonical image ids', async () => {
      const { create, controller } = await setupCreate();

      await expect(
        controller.create(createDto({ allowCustomerOsImageSelection: true, allowedOsImages: ['ubuntu-*'] })),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(create).not.toHaveBeenCalled();
    });

    it('create rejects an invalid default image in providerConfigDefaults', async () => {
      const { create, controller } = await setupCreate();

      await expect(
        controller.create(createDto({ providerConfigDefaults: { osImage: 'not an image' } })),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(create).not.toHaveBeenCalled();
    });

    it('create rejects the flag for plans without a service type', async () => {
      const { create, controller } = await setupCreate();

      await expect(
        controller.create(createDto({ serviceTypeId: null, allowCustomerOsImageSelection: true })),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(create).not.toHaveBeenCalled();
      expect(planOsImageValidationStub.assertPlan).not.toHaveBeenCalled();
    });

    it('create validates the plan OS image configuration with the normalized values', async () => {
      const { controller } = await setupCreate();

      await controller.create(
        createDto({
          allowCustomerOsImageSelection: true,
          allowedOsImages: ['UBUNTU-24.04'],
          providerConfigDefaults: { osImage: 'Ubuntu-24.04', osImageByProvider: { hetzner: 'ubuntu-24.04' } },
        }),
      );

      expect(planOsImageValidationStub.assertPlan).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceTypeId: basePlanRow.serviceTypeId,
          allowCustomerOsImageSelection: true,
          allowedOsImages: ['ubuntu-24.04'],
          providerConfigDefaults: expect.objectContaining({
            osImage: 'ubuntu-24.04',
            osImageByProvider: { hetzner: 'ubuntu-24.04' },
          }),
          allowCustomerProviderSelection: false,
        }),
      );
    });

    it('create stops when the OS image validation fails', async () => {
      const { create, controller } = await setupCreate();

      planOsImageValidationStub.assertPlan.mockRejectedValueOnce(new BadRequestException('no image'));

      await expect(controller.create(createDto({ allowCustomerOsImageSelection: true }))).rejects.toThrow('no image');
      expect(create).not.toHaveBeenCalled();
    });

    it('create publishes service_plan.allowed_os_images_changed when the flag is on', async () => {
      const { controller } = await setupCreate();

      await controller.create(createDto({ allowCustomerOsImageSelection: true, allowedOsImages: ['ubuntu-26.04'] }));

      expect(notificationPublisherStub.publishServicePlanAllowedOsImagesChanged).toHaveBeenCalledWith(
        expect.objectContaining({
          servicePlanName: 'Basic',
          serviceTypeId: basePlanRow.serviceTypeId,
          previousAllowCustomerOsImageSelection: false,
          previousAllowedOsImages: [],
          nextAllowCustomerOsImageSelection: true,
          nextAllowedOsImages: ['ubuntu-26.04'],
        }),
      );
    });

    it('update validates with the stored values merged with the request', async () => {
      const { controller } = await setupUpdate({
        allowCustomerOsImageSelection: true,
        allowedOsImages: ['ubuntu-24.04'],
        providerConfigDefaults: { osImage: 'ubuntu-24.04' },
      });

      await controller.update(planId, { allowedOsImages: ['ubuntu-26.04', 'Ubuntu-24.04'] } as UpdateServicePlanDto);

      expect(planOsImageValidationStub.assertPlan).toHaveBeenCalledWith(
        expect.objectContaining({
          serviceTypeId: basePlanRow.serviceTypeId,
          allowCustomerOsImageSelection: true,
          allowedOsImages: ['ubuntu-26.04', 'ubuntu-24.04'],
          providerConfigDefaults: { osImage: 'ubuntu-24.04' },
        }),
      );
    });

    it('update validates the new providerConfigDefaults when they are sent', async () => {
      const { update, controller } = await setupUpdate({ providerConfigDefaults: { osImage: 'ubuntu-24.04' } });

      await controller.update(planId, {
        providerConfigDefaults: { osImage: 'Debian-12' },
      } as UpdateServicePlanDto);

      expect(planOsImageValidationStub.assertPlan).toHaveBeenCalledWith(
        expect.objectContaining({
          allowCustomerOsImageSelection: false,
          allowedOsImages: [],
          providerConfigDefaults: expect.objectContaining({ osImage: 'debian-12' }),
        }),
      );
      expect(update.mock.calls[0][1].providerConfigDefaults).toEqual(expect.objectContaining({ osImage: 'debian-12' }));
    });

    it('update does not validate OS images when nothing relevant changes', async () => {
      const { controller } = await setupUpdate({});

      await controller.update(planId, { name: 'Renamed' } as UpdateServicePlanDto);

      expect(planOsImageValidationStub.assertPlan).not.toHaveBeenCalled();
      expect(notificationPublisherStub.publishServicePlanAllowedOsImagesChanged).not.toHaveBeenCalled();
    });

    it('update rejects invalid allow-list ids with 400', async () => {
      const { update, controller } = await setupUpdate({ allowCustomerOsImageSelection: true });

      await expect(
        controller.update(planId, { allowedOsImages: ['ubuntu>=24.04'] } as UpdateServicePlanDto),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(update).not.toHaveBeenCalled();
    });

    it('update rejects the flag for plans without a service type', async () => {
      const { update, controller } = await setupUpdate({ serviceTypeId: null });

      await expect(
        controller.update(planId, { allowCustomerOsImageSelection: true } as UpdateServicePlanDto),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(update).not.toHaveBeenCalled();
    });

    it('update persists the flag and list and publishes the change', async () => {
      const { update, controller } = await setupUpdate({
        allowCustomerOsImageSelection: false,
        allowedOsImages: [],
      });
      const result = await controller.update(planId, {
        allowCustomerOsImageSelection: true,
        allowedOsImages: ['debian-12'],
      } as UpdateServicePlanDto);

      expect(update).toHaveBeenCalledWith(
        planId,
        expect.objectContaining({ allowCustomerOsImageSelection: true, allowedOsImages: ['debian-12'] }),
      );
      expect(notificationPublisherStub.publishServicePlanAllowedOsImagesChanged).toHaveBeenCalledWith(
        expect.objectContaining({
          servicePlanId: planId,
          previousAllowCustomerOsImageSelection: false,
          previousAllowedOsImages: [],
          nextAllowCustomerOsImageSelection: true,
          nextAllowedOsImages: ['debian-12'],
        }),
      );
      expect(result.allowCustomerOsImageSelection).toBe(true);
      expect(result.allowedOsImages).toEqual(['debian-12']);
    });

    it('update does not publish when the allow-list is the same set in another order', async () => {
      const { controller } = await setupUpdate({
        allowCustomerOsImageSelection: true,
        allowedOsImages: ['ubuntu-26.04', 'debian-12'],
      });

      await controller.update(planId, {
        allowCustomerOsImageSelection: true,
        allowedOsImages: ['debian-12', 'ubuntu-26.04'],
      } as UpdateServicePlanDto);

      expect(notificationPublisherStub.publishServicePlanAllowedOsImagesChanged).not.toHaveBeenCalled();
    });

    it('update turning the flag off clears the list and publishes the change', async () => {
      const { update, controller } = await setupUpdate({
        allowCustomerOsImageSelection: true,
        allowedOsImages: ['ubuntu-26.04'],
      });

      await controller.update(planId, { allowCustomerOsImageSelection: false } as UpdateServicePlanDto);

      expect(update).toHaveBeenCalledWith(
        planId,
        expect.objectContaining({ allowCustomerOsImageSelection: false, allowedOsImages: [] }),
      );
      expect(notificationPublisherStub.publishServicePlanAllowedOsImagesChanged).toHaveBeenCalledWith(
        expect.objectContaining({
          previousAllowCustomerOsImageSelection: true,
          previousAllowedOsImages: ['ubuntu-26.04'],
          nextAllowCustomerOsImageSelection: false,
          nextAllowedOsImages: [],
        }),
      );
    });

    it('get maps missing OS image columns to defaults', async () => {
      const moduleRef = await setupRepositoryMock({
        findAll: jest.fn(),
        findByIdOrThrow: jest.fn().mockResolvedValue({
          ...basePlanRow,
          allowCustomerOsImageSelection: undefined,
          allowedOsImages: undefined,
        }),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      });
      const result = await moduleRef.get(ServicePlansController).get(planId, { user: { roles: ['admin'] } } as never);

      expect(result.allowCustomerOsImageSelection).toBe(false);
      expect(result.allowedOsImages).toEqual([]);
    });
  });

  describe('customer currency', () => {
    const customer = { user: { id: 'user-1', roles: ['user'] } } as never;
    const admin = { user: { id: 'admin-1', roles: ['admin'] } } as never;
    const pricedRow = { ...basePlanRow, basePrice: '10', marginPercent: '20', marginFixed: '1' };

    afterEach(() => {
      customerCurrencyStub.resolve.mockResolvedValue('EUR');
      currencyPricingStub.priceMany.mockReset();
    });

    async function controllerFor(row: unknown) {
      const moduleRef = await setupRepositoryMock({
        findAll: jest.fn().mockResolvedValue([row]),
        findByIdOrThrow: jest.fn().mockResolvedValue(row),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      });

      return moduleRef.get(ServicePlansController);
    }

    it('EUR customers get the unchanged EUR price without any currency pricing call', async () => {
      const controller = await controllerFor(pricedRow);
      const response = await controller.get(pricedRow.id, customer);

      expect(response.customerPrice).toBe(13);
      expect(response.currency).toBe('EUR');
      expect(response).not.toHaveProperty('priceUnavailable');
      expect(currencyPricingStub.priceMany).not.toHaveBeenCalled();
    });

    it('prices plans in the customer currency and flags missing prices', async () => {
      customerCurrencyStub.resolve.mockResolvedValue('USD');
      currencyPricingStub.priceMany.mockResolvedValueOnce([{ amount: 14.5, currency: 'USD', source: 'explicit' }]);

      const controller = await controllerFor(pricedRow);
      const [priced] = await controller.list(undefined, undefined, undefined, undefined, customer);

      expect(customerCurrencyStub.resolve).toHaveBeenCalledWith('user-1');
      expect(currencyPricingStub.priceMany).toHaveBeenCalledWith(
        'service_plan',
        [{ targetId: pricedRow.id, eurAmount: 13 }],
        'USD',
        { allowMissing: true },
      );
      expect(priced).toEqual(expect.objectContaining({ customerPrice: 14.5, currency: 'USD' }));

      currencyPricingStub.priceMany.mockResolvedValueOnce([null]);

      const missing = await controller.get(pricedRow.id, customer);

      expect(missing).toEqual(
        expect.objectContaining({ customerPrice: null, currency: 'USD', priceUnavailable: true }),
      );
    });

    it('admins keep the canonical EUR prices', async () => {
      customerCurrencyStub.resolve.mockResolvedValue('USD');

      const controller = await controllerFor(pricedRow);
      const response = await controller.get(pricedRow.id, admin);

      expect(response).toEqual(expect.objectContaining({ customerPrice: 13, currency: 'EUR' }));
      expect(currencyPricingStub.priceMany).not.toHaveBeenCalled();
    });

    it('prices order addons in the customer currency', async () => {
      const planWithAddons = { ...basePlanRow, providerConfigDefaults: { allowedAddonIds: ['addon-1', 'addon-2'] } };

      addonsRepositoryStub.findByIds.mockResolvedValue([
        {
          id: 'addon-1',
          key: 'backup',
          name: 'Backup',
          isActive: true,
          compatibleProviders: [],
          implementationType: 'module',
          basePrice: '5',
          priceIntervalType: BillingIntervalType.MONTH,
          priceIntervalValue: 1,
        },
        {
          id: 'addon-2',
          key: 'ipv4',
          name: 'IPv4',
          isActive: true,
          compatibleProviders: [],
          implementationType: 'module',
          basePrice: '2',
          priceIntervalType: BillingIntervalType.MONTH,
          priceIntervalValue: 1,
        },
      ]);
      customerCurrencyStub.resolve.mockResolvedValue('USD');
      currencyPricingStub.priceMany.mockResolvedValueOnce([{ amount: 5.5, currency: 'USD', source: 'derived' }, null]);

      const controller = await controllerFor(planWithAddons);
      const result = await controller.listOrderAddons(planWithAddons.id, 'digital-ocean', customer);

      expect(result.map((addon) => [addon.id, addon.basePrice, addon.periodPrice, addon.currency])).toEqual([
        ['addon-1', '5.5', 5.5, 'USD'],
        ['addon-2', null, null, 'USD'],
      ]);
      expect(result[1].priceUnavailable).toBe(true);
      expect(result[0].priceUnavailable).toBeUndefined();
    });
  });
});
