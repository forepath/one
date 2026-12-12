import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { BillingIntervalType } from '../entities/service-plan.entity';
import { AddonsRepository } from '../repositories/addons.repository';
import { AddonChildrenService } from '../services/addon-children.service';
import { AddonService } from '../services/addon.service';
import { CatalogPriceViewsService } from '../services/catalog-price-views.service';
import { CatalogPricesService } from '../services/catalog-prices.service';
import { MeterService } from '../services/meter.service';
import { PlanBaseCurrencyService } from '../services/plan-base-currency.service';

import { AddonsController } from './addons.controller';

describe('AddonsController', () => {
  const addonChildren = {
    validateChildAddonLists: jest.fn(async (_parent: string | null, childAddonIds: string[], mandatory: string[]) => ({
      childAddonIds: childAddonIds ?? [],
      mandatoryChildAddonIds: mandatory ?? [],
    })),
    assertNotReferencedAsChild: jest.fn().mockResolvedValue(undefined),
    declaredChildLinksForAddon: jest.fn().mockResolvedValue([]),
    declaredChildLinksForCloudInitConfig: jest.fn().mockResolvedValue([]),
  };
  const catalogPriceViews = {
    forTargets: jest.fn(async () => new Map()),
    validateInput: jest.fn((_type: unknown, prices: unknown) => prices ?? []),
    save: jest.fn(async () => undefined),
    deleteForTargets: jest.fn(async () => undefined),
  };
  let meterService: Record<string, jest.Mock>;

  beforeEach(() => {
    jest.clearAllMocks();
    catalogPriceViews.forTargets.mockImplementation(async () => new Map());
  });

  const sampleRow = {
    id: '11111111-1111-4111-8111-111111111111',
    tenantId: 'default',
    key: 'av',
    name: 'Antivirus',
    description: 'AV agent',
    implementationType: 'cloud_init_script' as const,
    moduleKey: null,
    scriptTemplate: '#!/bin/bash\necho {{env.REGION}}',
    configSchema: {
      environmentVariables: [{ key: 'REGION', label: 'Region', showInOrderForm: true, hasDefault: false }],
    },
    configDefaultValues: { REGION: 'eu' },
    compatibleProviders: ['hetzner'],
    basePrice: '5',
    priceIntervalType: BillingIntervalType.MONTH,
    priceIntervalValue: 1,
    isActive: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  };
  const createModule = async (repository: Record<string, jest.Mock>, addonService: Record<string, jest.Mock>) => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AddonsController],
      providers: [
        { provide: AddonsRepository, useValue: repository },
        { provide: AddonService, useValue: addonService },
        {
          provide: MeterService,
          useValue: (meterService = {
            listAddonMeters: jest.fn().mockResolvedValue([]),
            attachAddonMeter: jest.fn(),
            updateAddonMeter: jest.fn(),
            detachAddonMeter: jest.fn(),
            syncAddonModuleMeters: jest.fn().mockResolvedValue([]),
          }),
        },
        { provide: CatalogPriceViewsService, useValue: catalogPriceViews },
        {
          provide: PlanBaseCurrencyService,
          useValue: {
            resolveAddon: jest.fn(async (input: { baseCurrency?: string; basePrice?: string | null }) => ({
              baseCurrency: input.baseCurrency ?? 'EUR',
              basePrice: input.basePrice,
              baseCurrencyBasePrice: null,
            })),
            syncAddonManagedPrice: jest.fn(),
          },
        },
        { provide: CatalogPricesService, useValue: { delete: jest.fn(), set: jest.fn() } },
        { provide: AddonChildrenService, useValue: addonChildren },
      ],
    }).compile();

    return moduleRef.get(AddonsController);
  };

  describe('list', () => {
    it('maps rows without default values', async () => {
      const repository = { findAll: jest.fn().mockResolvedValue([sampleRow]) };
      const addonService = {};
      const controller = await createModule(repository, addonService);
      const result = await controller.list();

      expect(result[0].defaultValues).toBeUndefined();
      expect(result[0].key).toBe('av');
      expect(repository.findAll).toHaveBeenCalledWith(10, 0, undefined);
    });

    it('passes pagination to repository', async () => {
      const repository = { findAll: jest.fn().mockResolvedValue([]) };
      const controller = await createModule(repository, {});

      await controller.list(25, 50);

      expect(repository.findAll).toHaveBeenCalledWith(25, 50, undefined);
    });
  });

  describe('get', () => {
    it('includes decrypted defaults for admin detail', async () => {
      const repository = { findByIdOrThrow: jest.fn().mockResolvedValue(sampleRow) };
      const controller = await createModule(repository, {});
      const result = await controller.get(sampleRow.id);

      expect(result.defaultValues).toEqual({ REGION: 'eu' });
    });
  });

  describe('create', () => {
    it('validates, resolves config, and persists addon', async () => {
      const repository = { create: jest.fn().mockResolvedValue(sampleRow) };
      const addonService = {
        validateCreatePayload: jest.fn(),
        resolveConfigForWrite: jest.fn().mockReturnValue({
          configSchema: sampleRow.configSchema,
          configDefaultValues: sampleRow.configDefaultValues,
        }),
      };
      const controller = await createModule(repository, addonService);
      const result = await controller.create({
        key: 'av',
        name: 'Antivirus',
        implementationType: 'cloud_init_script',
        scriptTemplate: '#!/bin/bash\necho {{env.REGION}}',
        configSchema: sampleRow.configSchema,
        defaultValues: { REGION: 'eu' },
        compatibleProviders: ['hetzner'],
        basePrice: '5',
        priceIntervalType: BillingIntervalType.MONTH,
        priceIntervalValue: 1,
      } as never);

      expect(addonService.validateCreatePayload).toHaveBeenCalled();
      expect(addonService.resolveConfigForWrite).toHaveBeenCalled();
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'av',
          implementationType: 'cloud_init_script',
          moduleKey: null,
          isActive: true,
        }),
      );
      expect(result.defaultValues).toEqual({ REGION: 'eu' });
    });

    it('persists the deprovision script template for script addons', async () => {
      const repository = { create: jest.fn().mockResolvedValue(sampleRow) };
      const addonService = {
        validateCreatePayload: jest.fn(),
        resolveConfigForWrite: jest.fn().mockReturnValue({
          configSchema: sampleRow.configSchema,
          configDefaultValues: {},
        }),
      };
      const controller = await createModule(repository, addonService);

      await controller.create({
        key: 'av',
        name: 'Antivirus',
        implementationType: 'cloud_init_script',
        scriptTemplate: '#!/bin/bash\necho {{env.REGION}}',
        deprovisionScriptTemplate: '#!/bin/bash\nremove {{env.REGION}}',
      } as never);

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ deprovisionScriptTemplate: '#!/bin/bash\nremove {{env.REGION}}' }),
      );
    });

    it('rejects deprovision script templates that cannot interpolate', async () => {
      const repository = { create: jest.fn() };
      const addonService = {
        validateCreatePayload: jest.fn(),
        resolveConfigForWrite: jest.fn().mockReturnValue({
          configSchema: { environmentVariables: [{ key: 'REGION', label: 'Region', showInOrderForm: true }] },
          configDefaultValues: {},
        }),
      };
      const controller = await createModule(repository, addonService);

      await expect(
        controller.create({
          key: 'av',
          name: 'Antivirus',
          implementationType: 'cloud_init_script',
          scriptTemplate: '#!/bin/bash\necho {{env.REGION}}',
          deprovisionScriptTemplate: '#!/bin/bash\nremove {{env.MISSING}}',
        } as never),
      ).rejects.toThrow(BadRequestException);
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('rejects invalid script templates that cannot interpolate', async () => {
      const repository = { create: jest.fn() };
      const addonService = {
        validateCreatePayload: jest.fn(),
        resolveConfigForWrite: jest.fn().mockReturnValue({
          configSchema: { environmentVariables: [{ key: 'REGION', label: 'Region', showInOrderForm: true }] },
          configDefaultValues: {},
        }),
      };
      const controller = await createModule(repository, addonService);

      await expect(
        controller.create({
          key: 'av',
          name: 'Antivirus',
          implementationType: 'cloud_init_script',
          scriptTemplate: '#!/bin/bash\necho {{env.MISSING}}',
        } as never),
      ).rejects.toThrow(BadRequestException);
      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('merges fields and persists update', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue(sampleRow),
        update: jest.fn().mockResolvedValue({ ...sampleRow, name: 'Renamed' }),
      };
      const addonService = {
        validateUpdatePayload: jest.fn().mockReturnValue({
          implementationType: 'cloud_init_script',
          moduleKey: null,
          scriptTemplate: sampleRow.scriptTemplate,
        }),
        resolveConfigForWrite: jest.fn(),
        assertNotReferencedByActivePlans: jest.fn(),
      };
      const controller = await createModule(repository, addonService);
      const result = await controller.update(sampleRow.id, { name: 'Renamed' } as never);

      expect(repository.update).toHaveBeenCalledWith(
        sampleRow.id,
        expect.objectContaining({ name: 'Renamed', implementationType: 'cloud_init_script' }),
      );
      expect(result.name).toBe('Renamed');
    });

    it('keeps the stored deprovision script when the payload omits it', async () => {
      const existing = { ...sampleRow, deprovisionScriptTemplate: '#!/bin/bash\nremove {{env.REGION}}' };
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue(existing),
        update: jest.fn().mockResolvedValue(existing),
      };
      const addonService = {
        validateUpdatePayload: jest.fn().mockReturnValue({
          implementationType: 'cloud_init_script',
          moduleKey: null,
          scriptTemplate: sampleRow.scriptTemplate,
        }),
        resolveConfigForWrite: jest.fn(),
        assertNotReferencedByActivePlans: jest.fn(),
      };
      const controller = await createModule(repository, addonService);
      const result = await controller.update(sampleRow.id, { name: 'Renamed' } as never);

      expect(repository.update).toHaveBeenCalledWith(
        sampleRow.id,
        expect.objectContaining({ deprovisionScriptTemplate: '#!/bin/bash\nremove {{env.REGION}}' }),
      );
      expect(result.deprovisionScriptTemplate).toBe('#!/bin/bash\nremove {{env.REGION}}');
    });

    it('resolves config when schema or defaults change', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue(sampleRow),
        update: jest.fn().mockResolvedValue(sampleRow),
      };
      const addonService = {
        validateUpdatePayload: jest.fn().mockReturnValue({
          implementationType: 'cloud_init_script',
          moduleKey: null,
          scriptTemplate: sampleRow.scriptTemplate,
        }),
        resolveConfigForWrite: jest.fn().mockReturnValue({
          configSchema: sampleRow.configSchema,
          configDefaultValues: { REGION: 'us' },
        }),
        assertNotReferencedByActivePlans: jest.fn(),
      };
      const controller = await createModule(repository, addonService);

      await controller.update(sampleRow.id, { defaultValues: { REGION: 'us' } } as never);

      expect(addonService.resolveConfigForWrite).toHaveBeenCalled();
      expect(repository.update).toHaveBeenCalledWith(
        sampleRow.id,
        expect.objectContaining({
          configDefaultValues: { REGION: 'us' },
        }),
      );
    });

    it('blocks deactivation when referenced by active plans', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue(sampleRow),
        update: jest.fn(),
      };
      const addonService = {
        validateUpdatePayload: jest.fn().mockReturnValue({
          implementationType: 'cloud_init_script',
          moduleKey: null,
          scriptTemplate: sampleRow.scriptTemplate,
        }),
        assertNotReferencedByActivePlans: jest.fn().mockRejectedValue(new Error('referenced')),
      };
      const controller = await createModule(repository, addonService);

      await expect(controller.update(sampleRow.id, { isActive: false } as never)).rejects.toThrow('referenced');
      expect(addonService.assertNotReferencedByActivePlans).toHaveBeenCalledWith(sampleRow.id);
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('allows deactivation when addon is already inactive', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue({ ...sampleRow, isActive: false }),
        update: jest.fn().mockResolvedValue({ ...sampleRow, isActive: false }),
      };
      const addonService = {
        validateUpdatePayload: jest.fn().mockReturnValue({
          implementationType: 'cloud_init_script',
          moduleKey: null,
          scriptTemplate: sampleRow.scriptTemplate,
        }),
        assertNotReferencedByActivePlans: jest.fn(),
      };
      const controller = await createModule(repository, addonService);

      await controller.update(sampleRow.id, { isActive: false } as never);

      expect(addonService.assertNotReferencedByActivePlans).not.toHaveBeenCalled();
      expect(repository.update).toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('asserts delete guards before delete', async () => {
      const repository = { delete: jest.fn().mockResolvedValue(undefined) };
      const addonService = {
        assertCanDelete: jest.fn().mockResolvedValue(undefined),
      };
      const controller = await createModule(repository, addonService);

      await controller.remove(sampleRow.id);

      expect(addonService.assertCanDelete).toHaveBeenCalledWith(sampleRow.id);
      expect(repository.delete).toHaveBeenCalledWith(sampleRow.id);
    });
  });

  describe('currency prices', () => {
    it('adds explicit and effective prices of the base price (null without base price)', async () => {
      const noPrice = { ...sampleRow, id: '22222222-2222-4222-8222-222222222222', basePrice: null };
      const views = {
        prices: [{ currency: 'USD', amount: 6 }],
        currencyPrices: [{ currency: 'USD', amount: 6, source: 'explicit' }],
      };

      catalogPriceViews.forTargets.mockImplementation(async () => new Map([[sampleRow.id, views]]));

      const controller = await createModule({ findAll: jest.fn().mockResolvedValue([sampleRow, noPrice]) }, {});
      const result = await controller.list();

      expect(catalogPriceViews.forTargets).toHaveBeenCalledWith('addon', [
        { targetId: sampleRow.id, eurAmount: 5 },
        { targetId: noPrice.id, eurAmount: null },
      ]);
      expect(result[0]).toEqual(expect.objectContaining(views));
      expect(result[1]).toEqual(expect.objectContaining({ prices: [], currencyPrices: [] }));
    });

    it('update validates prices first and replaces them after saving the addon', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue(sampleRow),
        update: jest.fn().mockResolvedValue(sampleRow),
      };
      const addonService = {
        validateUpdatePayload: jest.fn().mockReturnValue({
          implementationType: sampleRow.implementationType,
          moduleKey: null,
          scriptTemplate: sampleRow.scriptTemplate,
        }),
      };
      const controller = await createModule(repository, addonService);
      const prices = [{ currency: 'CHF', amount: 4.5 }];

      await controller.update(sampleRow.id, { prices });

      expect(catalogPriceViews.validateInput).toHaveBeenCalledWith('addon', prices, 'EUR');
      expect(catalogPriceViews.save).toHaveBeenCalledWith('addon', sampleRow.id, prices, undefined);
    });

    it('remove deletes the addon prices and the prices of its meter overrides', async () => {
      const repository = { delete: jest.fn().mockResolvedValue(undefined) };
      const controller = await createModule(repository, { assertCanDelete: jest.fn().mockResolvedValue(undefined) });

      meterService.listAddonMeters.mockResolvedValueOnce([{ attachmentId: 'link-1', meterId: 'm-1' }]);

      await controller.remove(sampleRow.id);

      expect(catalogPriceViews.deleteForTargets).toHaveBeenCalledWith('addon', [sampleRow.id]);
      expect(catalogPriceViews.deleteForTargets).toHaveBeenCalledWith('addon_meter', ['link-1']);
    });
  });
});
