import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { QueryFailedError } from 'typeorm';

import { ServiceTypeEntity } from '../entities/service-type.entity';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { ServicePlanPriceVariantsRepository } from '../repositories/service-plan-price-variants.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../repositories/service-types.repository';
import { CustomerCatalogPricingService } from '../services/customer-catalog-pricing.service';
import { MeterService } from '../services/meter.service';
import { OsImageSelectionService } from '../services/os-image-selection.service';
import { PlanInfrastructurePriceService } from '../services/plan-infrastructure-price.service';
import { PricingService } from '../services/pricing.service';
import { ProviderLocationsService } from '../services/provider-locations.service';
import { ProviderRegistryService } from '../services/provider-registry.service';
import { ProviderServerTypesService } from '../services/provider-server-types.service';
import { registerTestClouds } from '../testing/clouds.testing';

import { ServiceTypesController } from './service-types.controller';

describe('ServiceTypesController', () => {
  beforeAll(() => registerTestClouds());

  const mockProviderServerTypes = {
    getServerTypes: jest.fn().mockResolvedValue([]),
  };
  const mockProviderLocations = {
    getLocations: jest.fn().mockResolvedValue([]),
  };
  const mockMeterService = {
    syncServiceTypeProviderMeters: jest.fn().mockResolvedValue([]),
    listServiceTypeMeters: jest.fn().mockResolvedValue([]),
    attachServiceTypeMeter: jest.fn(),
    updateServiceTypeMeter: jest.fn(),
    detachServiceTypeMeter: jest.fn(),
    deleteOverridePrices: jest.fn().mockResolvedValue(undefined),
  };
  const notificationPublisherStub = {
    publishServiceTypeAllowedProvidersChanged: jest.fn(),
    publishServiceType: jest.fn(),
  };
  const providerRegistryStub = {
    getProviders: jest.fn().mockReturnValue([]),
    getProvider: jest.fn((id: string) => ({ id, compatibilityGroup: 'host-cloud-init' })),
  };
  const mockServiceTypeRow: ServiceTypeEntity = {
    id: '11111111-1111-4111-8111-111111111111',
    key: 'hetzner-default',
    tenantId: 'default',
    name: 'Hetzner',
    provider: 'hetzner',
    allowedProviders: ['hetzner'],
    configSchema: {},
    isActive: true,
    disallowStatutoryWithdrawal: false,
    providerDefaults: { HETZNER_API_TOKEN: 'stored-secret' },
    createdAt: new Date('2024-01-01T00:00:00Z'),
    updatedAt: new Date('2024-01-01T00:00:00Z'),
  };
  const meterProvider = { provide: MeterService, useValue: mockMeterService };
  const notificationProvider = {
    provide: BillingNotificationPublisher,
    useValue: notificationPublisherStub,
  };
  const servicePlansRepositoryStub = {
    findByIdOrThrow: jest
      .fn()
      .mockResolvedValue({ id: 'plan-1', basePrice: '10', marginPercent: '20', marginFixed: '1' }),
  };
  const customerCatalogPricingStub = {
    currencyForRequest: jest.fn().mockResolvedValue('EUR'),
    deriveAmount: jest.fn(),
  };
  const pricingProviders = [
    { provide: ServicePlansRepository, useValue: servicePlansRepositoryStub },
    PricingService,
    { provide: CustomerCatalogPricingService, useValue: customerCatalogPricingStub },
  ];
  const adminRequest = { user: { id: 'admin-1', roles: ['admin'] } } as never;
  const customerRequest = { user: { id: 'user-1', roles: ['user'] } } as never;

  beforeEach(() => {
    jest.clearAllMocks();
    providerRegistryStub.getProvider.mockImplementation((id: string) => ({
      id,
      compatibilityGroup: 'host-cloud-init',
    }));
  });

  describe('getProviderServerTypes', () => {
    it('should return server types for a provider', async () => {
      const serverTypes = [{ id: 'cax11', name: 'CAX11', cores: 2, memory: 4, disk: 40, priceMonthly: 4.51 }];
      const serverTypesService = {
        getServerTypes: jest.fn().mockResolvedValue(serverTypes),
      };
      const moduleRef = await Test.createTestingModule({
        controllers: [ServiceTypesController],
        providers: [
          { provide: ServiceTypesRepository, useValue: {} },
          { provide: ProviderRegistryService, useValue: providerRegistryStub },
          { provide: ProviderServerTypesService, useValue: serverTypesService },
          PlanInfrastructurePriceService,
          { provide: ServicePlanPriceVariantsRepository, useValue: { findByPlanId: jest.fn(async () => []) } },
          { provide: ProviderLocationsService, useValue: mockProviderLocations },
          meterProvider,
          notificationProvider,
          ...pricingProviders,
        ],
      }).compile();
      const controller = moduleRef.get(ServiceTypesController);
      const result = await controller.getProviderServerTypes('hetzner', undefined, undefined, adminRequest);

      expect(result).toEqual(serverTypes);
      expect(serverTypesService.getServerTypes).toHaveBeenCalledWith('hetzner', undefined);
    });

    it("reads the catalog of the caller's own cloud account and shows no price per type for own prices", async () => {
      const ownDefaults = { AWS: 'customer' };
      const providerDefaultsOfOwnAccount = jest.fn().mockResolvedValue(ownDefaults);
      const planPrices = {
        serverTypesForPlan: jest
          .fn()
          .mockResolvedValue([{ id: 't3.medium', name: 'T3', cores: 2, memory: 4, disk: 40, priceMonthly: 10 }]),
      };
      const locations = { getLocations: jest.fn().mockResolvedValue([]) };
      const controller = new ServiceTypesController(
        { findByIdOrThrow: jest.fn() } as never,
        providerRegistryStub as never,
        {} as never,
        locations as never,
        {} as never,
        notificationPublisherStub as never,
        servicePlansRepositoryStub as never,
        new PricingService(),
        customerCatalogPricingStub as never,
        planPrices as never,
        undefined,
        undefined,
        { providerDefaultsOfOwnAccount } as never,
      );
      const load = () =>
        controller.getProviderServerTypes('aws', 'st-1', 'plan-1', customerRequest, undefined, 'acc-1');

      servicePlansRepositoryStub.findByIdOrThrow.mockResolvedValueOnce({
        id: 'plan-1',
        basePrice: '10',
        customerCloudAccountMode: 'optional',
        customerCloudPricingMode: 'custom',
        customerCloudBasePrice: '7',
      });
      await expect(load()).resolves.toEqual([{ id: 't3.medium', name: 'T3', cores: 2, memory: 4, disk: 40 }]);
      expect(providerDefaultsOfOwnAccount).toHaveBeenCalledWith({
        userId: 'user-1',
        accountId: 'acc-1',
        providerId: 'aws',
      });
      expect(planPrices.serverTypesForPlan).toHaveBeenCalledWith(expect.anything(), 'aws', undefined, ownDefaults);

      // Standard prices depend on the server type.
      await expect(load()).resolves.toEqual([expect.objectContaining({ customerPrice: expect.any(Number) })]);

      await controller.getProviderLocations('aws', 'st-1', customerRequest, 'acc-1');
      expect(locations.getLocations).toHaveBeenCalledWith('aws', ownDefaults);
    });

    it('hides provider (purchase) prices from customers and returns the plan price per server type', async () => {
      const serverTypesService = {
        getServerTypes: jest
          .fn()
          .mockResolvedValue([
            { id: 'cax11', name: 'CAX11', cores: 2, memory: 4, disk: 40, priceMonthly: 10, priceHourly: 0.02 },
          ]),
      };
      const moduleRef = await Test.createTestingModule({
        controllers: [ServiceTypesController],
        providers: [
          { provide: ServiceTypesRepository, useValue: {} },
          { provide: ProviderRegistryService, useValue: providerRegistryStub },
          { provide: ProviderServerTypesService, useValue: serverTypesService },
          PlanInfrastructurePriceService,
          { provide: ServicePlanPriceVariantsRepository, useValue: { findByPlanId: jest.fn(async () => []) } },
          { provide: ProviderLocationsService, useValue: mockProviderLocations },
          meterProvider,
          notificationProvider,
          ...pricingProviders,
        ],
      }).compile();
      const controller = moduleRef.get(ServiceTypesController);
      const withoutPlan = await controller.getProviderServerTypes('hetzner', undefined, undefined, customerRequest);

      expect(withoutPlan).toEqual([{ id: 'cax11', name: 'CAX11', cores: 2, memory: 4, disk: 40 }]);

      const withPlan = await controller.getProviderServerTypes(
        'hetzner',
        undefined,
        '6f9619ff-8b86-4011-b42d-00c04fc964ff',
        customerRequest,
      );

      // 10 + 20 % + 1 fixed margin
      expect(withPlan).toEqual([{ id: 'cax11', name: 'CAX11', cores: 2, memory: 4, disk: 40, customerPrice: 13 }]);

      const forAdmin = await controller.getProviderServerTypes(
        'hetzner',
        undefined,
        '6f9619ff-8b86-4011-b42d-00c04fc964ff',
        adminRequest,
      );

      expect(forAdmin[0]).toEqual(expect.objectContaining({ priceMonthly: 10, priceHourly: 0.02, customerPrice: 13 }));
      expect(customerCatalogPricingStub.deriveAmount).not.toHaveBeenCalled();
    });

    it('gives customers with another billing currency the plan price in that currency', async () => {
      const serverTypesService = {
        getServerTypes: jest.fn().mockResolvedValue([
          { id: 'cax11', name: 'CAX11', cores: 2, memory: 4, disk: 40, priceMonthly: 10, currency: 'EUR' },
          { id: 'cax21', name: 'CAX21', cores: 4, memory: 8, disk: 80, priceMonthly: 20, currency: 'EUR' },
        ]),
      };
      const moduleRef = await Test.createTestingModule({
        controllers: [ServiceTypesController],
        providers: [
          { provide: ServiceTypesRepository, useValue: {} },
          { provide: ProviderRegistryService, useValue: providerRegistryStub },
          { provide: ProviderServerTypesService, useValue: serverTypesService },
          PlanInfrastructurePriceService,
          { provide: ServicePlanPriceVariantsRepository, useValue: { findByPlanId: jest.fn(async () => []) } },
          { provide: ProviderLocationsService, useValue: mockProviderLocations },
          meterProvider,
          notificationProvider,
          ...pricingProviders,
        ],
      }).compile();
      const controller = moduleRef.get(ServiceTypesController);

      customerCatalogPricingStub.currencyForRequest.mockResolvedValueOnce('USD');
      customerCatalogPricingStub.deriveAmount.mockResolvedValueOnce(14.3).mockResolvedValueOnce(null);

      const result = await controller.getProviderServerTypes(
        'hetzner',
        undefined,
        '6f9619ff-8b86-4011-b42d-00c04fc964ff',
        customerRequest,
      );

      expect(customerCatalogPricingStub.deriveAmount).toHaveBeenNthCalledWith(1, 13, 'USD');
      expect(result).toEqual([
        { id: 'cax11', name: 'CAX11', cores: 2, memory: 4, disk: 40, currency: 'USD', customerPrice: 14.3 },
        { id: 'cax21', name: 'CAX21', cores: 4, memory: 8, disk: 80, currency: 'USD', priceUnavailable: true },
      ]);
    });

    it('hides original catalog prices from customers and gives no plan price when the price is unavailable', async () => {
      const serverTypesService = {
        getServerTypes: jest.fn().mockResolvedValue([
          {
            id: 's-1',
            name: 'S-1',
            cores: 1,
            memory: 1,
            disk: 25,
            currency: 'EUR',
            providerCurrency: 'USD',
            providerPriceMonthly: 6,
            priceUnavailable: true,
          },
        ]),
      };
      const moduleRef = await Test.createTestingModule({
        controllers: [ServiceTypesController],
        providers: [
          { provide: ServiceTypesRepository, useValue: {} },
          { provide: ProviderRegistryService, useValue: providerRegistryStub },
          { provide: ProviderServerTypesService, useValue: serverTypesService },
          PlanInfrastructurePriceService,
          { provide: ServicePlanPriceVariantsRepository, useValue: { findByPlanId: jest.fn(async () => []) } },
          { provide: ProviderLocationsService, useValue: mockProviderLocations },
          meterProvider,
          notificationProvider,
          ...pricingProviders,
        ],
      }).compile();
      const controller = moduleRef.get(ServiceTypesController);
      const forCustomer = await controller.getProviderServerTypes(
        'digital-ocean',
        undefined,
        '6f9619ff-8b86-4011-b42d-00c04fc964ff',
        customerRequest,
      );

      expect(forCustomer).toEqual([
        { id: 's-1', name: 'S-1', cores: 1, memory: 1, disk: 25, currency: 'EUR', priceUnavailable: true },
      ]);

      const forAdmin = await controller.getProviderServerTypes('digital-ocean', undefined, undefined, adminRequest);

      expect(forAdmin[0]).toEqual(
        expect.objectContaining({ providerCurrency: 'USD', providerPriceMonthly: 6, priceUnavailable: true }),
      );
      expect(forAdmin[0].priceMonthly).toBeUndefined();
    });

    it('should resolve credentials from service type when serviceTypeId query is set', async () => {
      const serverTypesService = {
        getServerTypes: jest.fn().mockResolvedValue([]),
      };
      const serviceTypesRepository = {
        findByIdOrThrow: jest.fn().mockResolvedValue(mockServiceTypeRow),
      };
      const moduleRef = await Test.createTestingModule({
        controllers: [ServiceTypesController],
        providers: [
          { provide: ServiceTypesRepository, useValue: serviceTypesRepository },
          { provide: ProviderRegistryService, useValue: providerRegistryStub },
          { provide: ProviderServerTypesService, useValue: serverTypesService },
          PlanInfrastructurePriceService,
          { provide: ServicePlanPriceVariantsRepository, useValue: { findByPlanId: jest.fn(async () => []) } },
          { provide: ProviderLocationsService, useValue: mockProviderLocations },
          meterProvider,
          notificationProvider,
          ...pricingProviders,
        ],
      }).compile();
      const controller = moduleRef.get(ServiceTypesController);

      await controller.getProviderServerTypes('hetzner', mockServiceTypeRow.id);

      expect(serverTypesService.getServerTypes).toHaveBeenCalledWith('hetzner', {
        HETZNER_API_TOKEN: 'stored-secret',
      });
    });
  });

  describe('getProviderLocations', () => {
    it('should return locations for a provider', async () => {
      const locations = [{ id: 'fsn1', name: 'Falkenstein' }];
      const locationsService = {
        getLocations: jest.fn().mockResolvedValue(locations),
      };
      const moduleRef = await Test.createTestingModule({
        controllers: [ServiceTypesController],
        providers: [
          { provide: ServiceTypesRepository, useValue: {} },
          { provide: ProviderRegistryService, useValue: providerRegistryStub },
          { provide: ProviderServerTypesService, useValue: mockProviderServerTypes },
          PlanInfrastructurePriceService,
          { provide: ServicePlanPriceVariantsRepository, useValue: { findByPlanId: jest.fn(async () => []) } },
          { provide: ProviderLocationsService, useValue: locationsService },
          meterProvider,
          notificationProvider,
          ...pricingProviders,
        ],
      }).compile();
      const controller = moduleRef.get(ServiceTypesController);
      const result = await controller.getProviderLocations('hetzner');

      expect(result).toEqual(locations);
      expect(locationsService.getLocations).toHaveBeenCalledWith('hetzner', undefined);
    });
  });

  describe('getProviderOsImages', () => {
    const catalog = [
      {
        id: 'ubuntu-26.04',
        providerImage: 'ubuntu-26.04',
        distribution: 'ubuntu',
        version: '26.04',
        label: 'Ubuntu 26.04',
        architectures: ['x86', 'arm'],
      },
    ];
    const createController = async (
      serviceTypesRepository: Record<string, jest.Mock>,
      osImageSelection?: Record<string, jest.Mock>,
    ) => {
      const moduleRef = await Test.createTestingModule({
        controllers: [ServiceTypesController],
        providers: [
          { provide: ServiceTypesRepository, useValue: serviceTypesRepository },
          { provide: ProviderRegistryService, useValue: providerRegistryStub },
          { provide: ProviderServerTypesService, useValue: mockProviderServerTypes },
          PlanInfrastructurePriceService,
          { provide: ServicePlanPriceVariantsRepository, useValue: { findByPlanId: jest.fn(async () => []) } },
          { provide: ProviderLocationsService, useValue: mockProviderLocations },
          meterProvider,
          notificationProvider,
          ...pricingProviders,
          ...(osImageSelection ? [{ provide: OsImageSelectionService, useValue: osImageSelection }] : []),
        ],
      }).compile();

      return moduleRef.get(ServiceTypesController);
    };

    it('returns [] when the OS image selection service is not available', async () => {
      const serviceTypesRepository = { findByIdOrThrow: jest.fn() };
      const controller = await createController(serviceTypesRepository);

      await expect(controller.getProviderOsImages('hetzner', mockServiceTypeRow.id)).resolves.toEqual([]);
      expect(serviceTypesRepository.findByIdOrThrow).not.toHaveBeenCalled();
    });

    it('loads the catalog without credentials when no service type is given', async () => {
      const serviceTypesRepository = { findByIdOrThrow: jest.fn() };
      const osImageSelection = { getCatalog: jest.fn().mockResolvedValue(catalog) };
      const controller = await createController(serviceTypesRepository, osImageSelection);
      const result = await controller.getProviderOsImages('hetzner');

      expect(result).toEqual(catalog);
      expect(osImageSelection.getCatalog).toHaveBeenCalledWith('hetzner', undefined, { serverType: null });
      expect(serviceTypesRepository.findByIdOrThrow).not.toHaveBeenCalled();
    });

    it('uses the service type provider defaults for an allowed provider', async () => {
      const serviceTypesRepository = { findByIdOrThrow: jest.fn().mockResolvedValue(mockServiceTypeRow) };
      const osImageSelection = { getCatalog: jest.fn().mockResolvedValue(catalog) };
      const controller = await createController(serviceTypesRepository, osImageSelection);

      await controller.getProviderOsImages('hetzner', mockServiceTypeRow.id);

      expect(serviceTypesRepository.findByIdOrThrow).toHaveBeenCalledWith(mockServiceTypeRow.id);
      expect(osImageSelection.getCatalog).toHaveBeenCalledWith(
        'hetzner',
        { HETZNER_API_TOKEN: 'stored-secret' },
        { serverType: null },
      );
    });

    it('never passes the service type credentials to a provider the service type does not allow', async () => {
      const serviceTypesRepository = { findByIdOrThrow: jest.fn().mockResolvedValue(mockServiceTypeRow) };
      const osImageSelection = { getCatalog: jest.fn().mockResolvedValue([]) };
      const controller = await createController(serviceTypesRepository, osImageSelection);

      await controller.getProviderOsImages('digital-ocean', mockServiceTypeRow.id);

      expect(osImageSelection.getCatalog).toHaveBeenCalledWith('digital-ocean', {}, { serverType: null });
    });

    it('passes a fixed server type through for architecture filtering', async () => {
      const osImageSelection = { getCatalog: jest.fn().mockResolvedValue([]) };
      const controller = await createController({ findByIdOrThrow: jest.fn() }, osImageSelection);

      await controller.getProviderOsImages('hetzner', undefined, ' cax11 ');

      expect(osImageSelection.getCatalog).toHaveBeenCalledWith('hetzner', undefined, { serverType: 'cax11' });
    });

    it('rejects malformed server types', async () => {
      const controller = await createController({ findByIdOrThrow: jest.fn() }, { getCatalog: jest.fn() });

      await expect(controller.getProviderOsImages('hetzner', undefined, 'cx22; drop')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('getProviders', () => {
    it('should return provider details from registry', async () => {
      const providerDetails = [
        { id: 'hetzner', displayName: 'Hetzner Cloud', configSchema: { required: ['location'] } },
      ];
      const providerRegistry = {
        getProviders: jest.fn().mockReturnValue(providerDetails),
        getProvider: jest.fn((id: string) => ({ id, compatibilityGroup: 'host-cloud-init' })),
      };
      const moduleRef = await Test.createTestingModule({
        controllers: [ServiceTypesController],
        providers: [
          { provide: ServiceTypesRepository, useValue: {} },
          { provide: ProviderRegistryService, useValue: providerRegistry },
          { provide: ProviderServerTypesService, useValue: mockProviderServerTypes },
          PlanInfrastructurePriceService,
          { provide: ServicePlanPriceVariantsRepository, useValue: { findByPlanId: jest.fn(async () => []) } },
          { provide: ProviderLocationsService, useValue: mockProviderLocations },
          meterProvider,
          notificationProvider,
          ...pricingProviders,
        ],
      }).compile();
      const controller = moduleRef.get(ServiceTypesController);
      const result = await controller.getProviders();

      expect(result).toEqual(providerDetails);
      expect(providerRegistry.getProviders).toHaveBeenCalled();
    });

    it('should return provider details with configSchema.properties.enum for select options', async () => {
      const providerDetails = [
        {
          id: 'hetzner',
          displayName: 'Hetzner Cloud',
          configSchema: {
            properties: {
              serverType: { type: 'string', enum: ['cax11', 'cpx11'] },
              location: { type: 'string', enum: ['fsn1', 'nbg1'] },
            },
          },
        },
      ];
      const providerRegistry = {
        getProviders: jest.fn().mockReturnValue(providerDetails),
        getProvider: jest.fn((id: string) => ({ id, compatibilityGroup: 'host-cloud-init' })),
      };
      const moduleRef = await Test.createTestingModule({
        controllers: [ServiceTypesController],
        providers: [
          { provide: ServiceTypesRepository, useValue: {} },
          { provide: ProviderRegistryService, useValue: providerRegistry },
          { provide: ProviderServerTypesService, useValue: mockProviderServerTypes },
          PlanInfrastructurePriceService,
          { provide: ServicePlanPriceVariantsRepository, useValue: { findByPlanId: jest.fn(async () => []) } },
          { provide: ProviderLocationsService, useValue: mockProviderLocations },
          meterProvider,
          notificationProvider,
          ...pricingProviders,
        ],
      }).compile();
      const controller = moduleRef.get(ServiceTypesController);
      const result = await controller.getProviders();

      expect(result).toHaveLength(1);
      const schema = result[0].configSchema as { properties?: Record<string, { enum?: string[] }> };

      expect(schema.properties?.serverType?.enum).toEqual(['cax11', 'cpx11']);
      expect(schema.properties?.location?.enum).toEqual(['fsn1', 'nbg1']);
    });
  });

  describe('create and update', () => {
    it('should persist sanitized providerDefaults on create and mask secrets in response', async () => {
      const createdRow = {
        ...mockServiceTypeRow,
        providerDefaults: { HETZNER_API_TOKEN: 'new-secret' },
      };
      const serviceTypesRepository = {
        create: jest.fn().mockResolvedValue(createdRow),
      };
      const moduleRef = await Test.createTestingModule({
        controllers: [ServiceTypesController],
        providers: [
          { provide: ServiceTypesRepository, useValue: serviceTypesRepository },
          { provide: ProviderRegistryService, useValue: providerRegistryStub },
          { provide: ProviderServerTypesService, useValue: mockProviderServerTypes },
          PlanInfrastructurePriceService,
          { provide: ServicePlanPriceVariantsRepository, useValue: { findByPlanId: jest.fn(async () => []) } },
          { provide: ProviderLocationsService, useValue: mockProviderLocations },
          meterProvider,
          notificationProvider,
          ...pricingProviders,
        ],
      }).compile();
      const controller = moduleRef.get(ServiceTypesController);
      const response = await controller.create({
        key: 'hetzner-default',
        name: 'Hetzner',
        provider: 'hetzner',
        providerDefaults: { HETZNER_API_TOKEN: '  new-secret  ' },
      });

      expect(serviceTypesRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          providerDefaults: { HETZNER_API_TOKEN: 'new-secret' },
        }),
      );
      expect(mockMeterService.syncServiceTypeProviderMeters).toHaveBeenCalledWith(createdRow);
      expect(notificationPublisherStub.publishServiceTypeAllowedProvidersChanged).toHaveBeenCalled();
      expect(notificationPublisherStub.publishServiceType).toHaveBeenCalledWith('service_type.created', createdRow);
      expect(response.providerDefaultsConfigured).toEqual({ HETZNER_API_TOKEN: true });
      expect(response).not.toHaveProperty('providerDefaults');
    });

    it('should replace providerDefaults on update without returning secret values', async () => {
      const updatedRow = {
        ...mockServiceTypeRow,
        providerDefaults: {},
      };
      const serviceTypesRepository = {
        findByIdOrThrow: jest.fn().mockResolvedValue(mockServiceTypeRow),
        update: jest.fn().mockResolvedValue(updatedRow),
      };
      const moduleRef = await Test.createTestingModule({
        controllers: [ServiceTypesController],
        providers: [
          { provide: ServiceTypesRepository, useValue: serviceTypesRepository },
          { provide: ProviderRegistryService, useValue: providerRegistryStub },
          { provide: ProviderServerTypesService, useValue: mockProviderServerTypes },
          PlanInfrastructurePriceService,
          { provide: ServicePlanPriceVariantsRepository, useValue: { findByPlanId: jest.fn(async () => []) } },
          { provide: ProviderLocationsService, useValue: mockProviderLocations },
          meterProvider,
          notificationProvider,
          ...pricingProviders,
        ],
      }).compile();
      const controller = moduleRef.get(ServiceTypesController);
      const response = await controller.update(mockServiceTypeRow.id, {
        providerDefaults: { HETZNER_API_TOKEN: '' },
      });

      expect(serviceTypesRepository.update).toHaveBeenCalledWith(
        mockServiceTypeRow.id,
        expect.objectContaining({ providerDefaults: {} }),
      );
      expect(mockMeterService.syncServiceTypeProviderMeters).toHaveBeenCalledWith(updatedRow);
      expect(notificationPublisherStub.publishServiceType).toHaveBeenCalledWith('service_type.updated', updatedRow);
      expect(response.providerDefaultsConfigured).toEqual({ HETZNER_API_TOKEN: false });
      expect(response).not.toHaveProperty('providerDefaults');
    });
  });

  describe('remove', () => {
    const build = async (deleteImpl: jest.Mock) => {
      const moduleRef = await Test.createTestingModule({
        controllers: [ServiceTypesController],
        providers: [
          { provide: ServiceTypesRepository, useValue: { delete: deleteImpl } },
          { provide: ProviderRegistryService, useValue: providerRegistryStub },
          { provide: ProviderServerTypesService, useValue: mockProviderServerTypes },
          PlanInfrastructurePriceService,
          { provide: ServicePlanPriceVariantsRepository, useValue: { findByPlanId: jest.fn(async () => []) } },
          { provide: ProviderLocationsService, useValue: mockProviderLocations },
          meterProvider,
          notificationProvider,
          ...pricingProviders,
        ],
      }).compile();

      return moduleRef.get(ServiceTypesController);
    };
    const id = '6f1b0c7e-3f4a-4b8e-9c1d-2a3b4c5d6e7f';

    it('deletes an unreferenced service type', async () => {
      const deleteImpl = jest.fn().mockResolvedValue(undefined);
      const controller = await build(deleteImpl);

      await controller.remove(id);

      expect(deleteImpl).toHaveBeenCalledWith(id);
      expect(notificationPublisherStub.publishServiceType).toHaveBeenCalledWith('service_type.deleted', { id });
    });

    it('removes the currency prices of the meter overrides after the delete', async () => {
      const links = [{ attachmentId: 'link-1', meterId: 'meter-1' }];

      mockMeterService.listServiceTypeMeters.mockResolvedValueOnce(links);
      mockMeterService.deleteOverridePrices.mockClear();

      const controller = await build(jest.fn().mockResolvedValue(undefined));

      await controller.remove(id);

      expect(mockMeterService.deleteOverridePrices).toHaveBeenCalledWith('service_type_meter', links);
    });

    it('keeps the override prices when the delete is blocked', async () => {
      const fkError = new QueryFailedError('DELETE', [], Object.assign(new Error('fk'), { code: '23503' }));

      mockMeterService.deleteOverridePrices.mockClear();

      const controller = await build(jest.fn().mockRejectedValue(fkError));

      await expect(controller.remove(id)).rejects.toThrow(BadRequestException);
      expect(mockMeterService.deleteOverridePrices).not.toHaveBeenCalled();
    });

    it('answers 400 instead of 500 when plans or subscriptions still reference it', async () => {
      const fkError = new QueryFailedError('DELETE', [], Object.assign(new Error('fk'), { code: '23503' }));
      const controller = await build(jest.fn().mockRejectedValue(fkError));

      await expect(controller.remove(id)).rejects.toThrow(BadRequestException);
      await expect(controller.remove(id)).rejects.toThrow(/still referenced/);
    });

    it('rethrows other errors', async () => {
      const controller = await build(jest.fn().mockRejectedValue(new Error('connection lost')));

      await expect(controller.remove(id)).rejects.toThrow('connection lost');
    });
  });
});
