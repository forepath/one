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
import { PlanOsImageValidationService } from '../services/plan-os-image-validation.service';

import { AddonsController } from './addons.controller';

describe('AddonsController', () => {
  const addonChildren = {
    validateChildAddonLists: jest.fn(async (_parent: string | null, childAddonIds: string[], mandatory: string[]) => ({
      childAddonIds: childAddonIds ?? [],
      mandatoryChildAddonIds: mandatory ?? [],
    })),
    assertNotReferencedAsChild: jest.fn().mockResolvedValue(undefined),
    declaredChildLinksForAddon: jest.fn().mockResolvedValue([]),
    declaredChildLinksForScript: jest.fn().mockResolvedValue([]),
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
    implementationType: 'script' as const,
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
  const createModule = async (
    repository: Record<string, jest.Mock>,
    addonService: Record<string, jest.Mock>,
    planOsImageValidation?: Record<string, jest.Mock>,
  ) => {
    const moduleRef = await Test.createTestingModule({
      controllers: [AddonsController],
      providers: [
        { provide: AddonsRepository, useValue: repository },
        { provide: AddonService, useValue: { assertIntegratedAddonUpdate: jest.fn(), ...addonService } },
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
        ...(planOsImageValidation ? [{ provide: PlanOsImageValidationService, useValue: planOsImageValidation }] : []),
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
        implementationType: 'script',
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
          implementationType: 'script',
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
        implementationType: 'script',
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
          implementationType: 'script',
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
          implementationType: 'script',
          scriptTemplate: '#!/bin/bash\necho {{env.MISSING}}',
        } as never),
      ).rejects.toThrow(BadRequestException);
      expect(repository.create).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('runs the integrated add-on guard before anything is persisted', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue({ ...sampleRow, isIntegrated: true }),
        update: jest.fn(),
      };
      const addonService = {
        assertIntegratedAddonUpdate: jest.fn(() => {
          throw new BadRequestException('Integrated add-ons cannot be deactivated');
        }),
        validateUpdatePayload: jest.fn(),
      };
      const controller = await createModule(repository, addonService);

      await expect(controller.update(sampleRow.id, { isActive: false } as never)).rejects.toThrow(
        'Integrated add-ons cannot be deactivated',
      );
      expect(addonService.validateUpdatePayload).not.toHaveBeenCalled();
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('maps the integrated flag into the response', async () => {
      const row = { ...sampleRow, isIntegrated: true };
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue(row),
        update: jest.fn().mockResolvedValue({ ...row, name: 'Renamed' }),
      };
      const addonService = {
        validateUpdatePayload: jest.fn().mockReturnValue({
          implementationType: 'script',
          moduleKey: null,
          scriptTemplate: sampleRow.scriptTemplate,
        }),
        resolveConfigForWrite: jest.fn(),
      };
      const controller = await createModule(repository, addonService);
      const result = await controller.update(sampleRow.id, { name: 'Renamed' } as never);

      expect(result.integrated).toBe(true);
    });

    it('merges fields and persists update', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue(sampleRow),
        update: jest.fn().mockResolvedValue({ ...sampleRow, name: 'Renamed' }),
      };
      const addonService = {
        validateUpdatePayload: jest.fn().mockReturnValue({
          implementationType: 'script',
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
        expect.objectContaining({ name: 'Renamed', implementationType: 'script' }),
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
          implementationType: 'script',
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
          implementationType: 'script',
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
          implementationType: 'script',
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
          implementationType: 'script',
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

  describe('compatibleOsImages', () => {
    const createAddonService = () => ({
      validateCreatePayload: jest.fn(),
      resolveConfigForWrite: jest.fn().mockReturnValue({
        configSchema: sampleRow.configSchema,
        configDefaultValues: sampleRow.configDefaultValues,
      }),
    });
    const updateAddonService = () => ({
      validateUpdatePayload: jest.fn().mockReturnValue({
        implementationType: 'script',
        moduleKey: null,
        scriptTemplate: sampleRow.scriptTemplate,
      }),
      resolveConfigForWrite: jest.fn(),
      assertNotReferencedByActivePlans: jest.fn(),
    });
    const createDto = (compatibleOsImages?: string[]) =>
      ({
        key: 'av',
        name: 'Antivirus',
        implementationType: 'script',
        scriptTemplate: '#!/bin/bash\necho {{env.REGION}}',
        configSchema: sampleRow.configSchema,
        defaultValues: { REGION: 'eu' },
        ...(compatibleOsImages ? { compatibleOsImages } : {}),
      }) as never;

    it('create normalizes the list and the response maps it', async () => {
      const repository = {
        create: jest.fn().mockImplementation(async (row: Record<string, unknown>) => ({ ...sampleRow, ...row })),
      };
      const controller = await createModule(repository, createAddonService());
      const result = await controller.create(createDto([' Ubuntu-2?.04', 'ubuntu-2?.04', 'debian>=12']));

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ compatibleOsImages: ['ubuntu-2?.04', 'debian>=12'] }),
      );
      expect(result.compatibleOsImages).toEqual(['ubuntu-2?.04', 'debian>=12']);
    });

    it('create defaults to [] and rows without a list map to []', async () => {
      const repository = { create: jest.fn().mockResolvedValue(sampleRow) };
      const controller = await createModule(repository, createAddonService());
      const result = await controller.create(createDto());

      expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ compatibleOsImages: [] }));
      expect(result.compatibleOsImages).toEqual([]);
    });

    it('create rejects an invalid pattern with 400', async () => {
      const repository = { create: jest.fn() };
      const controller = await createModule(repository, createAddonService());

      await expect(controller.create(createDto(['ubuntu 24.04']))).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('update rejects an invalid pattern with 400', async () => {
      const repository = { findByIdOrThrow: jest.fn().mockResolvedValue(sampleRow), update: jest.fn() };
      const validation = { assertActivePlansStillValid: jest.fn() };
      const controller = await createModule(repository, updateAddonService(), validation);

      await expect(
        controller.update(sampleRow.id, { compatibleOsImages: ['ubuntu=>24'] } as never),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(validation.assertActivePlansStillValid).not.toHaveBeenCalled();
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('update revalidates all active plans with the new list as addon override when it changes', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue({ ...sampleRow, compatibleOsImages: ['ubuntu-*'] }),
        update: jest.fn().mockResolvedValue(sampleRow),
      };
      const validation = { assertActivePlansStillValid: jest.fn().mockResolvedValue(undefined) };
      const controller = await createModule(repository, updateAddonService(), validation);

      await controller.update(sampleRow.id, { compatibleOsImages: ['Ubuntu>=26.04'] } as never);

      expect(validation.assertActivePlansStillValid).toHaveBeenCalledTimes(1);
      const [filter, overrides] = validation.assertActivePlansStillValid.mock.calls[0];

      expect(filter({})).toBe(true);
      expect(overrides).toEqual({ addons: new Map([[sampleRow.id, ['ubuntu>=26.04']]]) });
      expect(repository.update).toHaveBeenCalledWith(
        sampleRow.id,
        expect.objectContaining({ compatibleOsImages: ['ubuntu>=26.04'] }),
      );
    });

    it('update skips revalidation when the list is unchanged', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue({ ...sampleRow, compatibleOsImages: ['debian-12', 'ubuntu-*'] }),
        update: jest.fn().mockResolvedValue(sampleRow),
      };
      const validation = { assertActivePlansStillValid: jest.fn() };
      const controller = await createModule(repository, updateAddonService(), validation);

      await controller.update(sampleRow.id, { compatibleOsImages: ['UBUNTU-*', 'debian-12'] } as never);

      expect(validation.assertActivePlansStillValid).not.toHaveBeenCalled();
      expect(repository.update).toHaveBeenCalledWith(
        sampleRow.id,
        expect.objectContaining({ compatibleOsImages: ['ubuntu-*', 'debian-12'] }),
      );
    });

    it('update leaves the list alone when omitted', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue({ ...sampleRow, compatibleOsImages: ['ubuntu-*'] }),
        update: jest.fn().mockResolvedValue(sampleRow),
      };
      const validation = { assertActivePlansStillValid: jest.fn() };
      const controller = await createModule(repository, updateAddonService(), validation);

      await controller.update(sampleRow.id, { name: 'Renamed' } as never);

      expect(validation.assertActivePlansStillValid).not.toHaveBeenCalled();
      expect(repository.update.mock.calls[0][1]).not.toHaveProperty('compatibleOsImages');
    });

    it('update propagates a revalidation failure without storing', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue({ ...sampleRow, compatibleOsImages: [] }),
        update: jest.fn(),
      };
      const validation = {
        assertActivePlansStillValid: jest.fn().mockRejectedValue(new BadRequestException('Plan "Pro": no image')),
      };
      const controller = await createModule(repository, updateAddonService(), validation);

      await expect(controller.update(sampleRow.id, { compatibleOsImages: ['debian-*'] } as never)).rejects.toThrow(
        'Plan "Pro": no image',
      );
      expect(repository.update).not.toHaveBeenCalled();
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
