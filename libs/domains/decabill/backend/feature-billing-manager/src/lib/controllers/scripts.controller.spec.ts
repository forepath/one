import { BadRequestException } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import { ScriptsRepository } from '../repositories/scripts.repository';
import { AddonChildrenService } from '../services/addon-children.service';
import { PlanOsImageValidationService } from '../services/plan-os-image-validation.service';
import { ScriptService } from '../services/script.service';

import { ScriptsController } from './scripts.controller';

describe('ScriptsController', () => {
  const addonChildren = {
    validateChildAddonLists: jest.fn(async (_parent: string | null, childAddonIds: string[], mandatory: string[]) => ({
      childAddonIds: childAddonIds ?? [],
      mandatoryChildAddonIds: mandatory ?? [],
    })),
    assertNotReferencedAsChild: jest.fn().mockResolvedValue(undefined),
    declaredChildLinksForAddon: jest.fn().mockResolvedValue([]),
    declaredChildLinksForScript: jest.fn().mockResolvedValue([]),
  };
  const sampleRow = {
    id: 'cfg-1',
    tenantId: 'default',
    key: 'my-app',
    name: 'My App',
    description: 'Test',
    provisioningMode: 'simple',
    dockerImage: 'nginx:alpine',
    containerPort: 8080,
    hostPort: 80,
    workDir: '/opt/custom-app',
    environmentVariables: [{ key: 'API_KEY', label: 'API Key', showInOrderForm: true, hasDefault: true }],
    serviceTabs: [],
    envDefaultValues: { API_KEY: 'secret' },
    isActive: true,
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  };
  const createModule = async (
    repository: Record<string, jest.Mock>,
    configService: Record<string, jest.Mock>,
    planOsImageValidation?: Record<string, jest.Mock>,
  ) => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ScriptsController],
      providers: [
        { provide: ScriptsRepository, useValue: repository },
        { provide: ScriptService, useValue: configService },
        { provide: AddonChildrenService, useValue: addonChildren },
        ...(planOsImageValidation ? [{ provide: PlanOsImageValidationService, useValue: planOsImageValidation }] : []),
      ],
    }).compile();

    return moduleRef.get(ScriptsController);
  };

  describe('list', () => {
    it('masks default values in list responses', async () => {
      const repository = { findAll: jest.fn().mockResolvedValue([sampleRow]) };
      const configService = { sanitizeEnvironmentVariables: jest.fn(), getOrderFields: jest.fn() };
      const controller = await createModule(repository, configService);
      const result = await controller.list();

      expect(result[0].defaultValues).toBeUndefined();
      expect(result[0].environmentVariables[0].hasDefault).toBe(true);
    });

    it('passes pagination to repository', async () => {
      const repository = { findAll: jest.fn().mockResolvedValue([]) };
      const configService = { sanitizeEnvironmentVariables: jest.fn(), getOrderFields: jest.fn() };
      const controller = await createModule(repository, configService);

      await controller.list(25, 50);

      expect(repository.findAll).toHaveBeenCalledWith(25, 50, undefined);
    });
  });

  describe('get', () => {
    it('includes decrypted defaults for admin detail', async () => {
      const repository = { findByIdOrThrow: jest.fn().mockResolvedValue(sampleRow) };
      const configService = { sanitizeEnvironmentVariables: jest.fn(), getOrderFields: jest.fn() };
      const controller = await createModule(repository, configService);
      const result = await controller.get('cfg-1');

      expect(result.defaultValues).toEqual({ API_KEY: 'secret' });
    });
  });

  describe('create', () => {
    it('sanitizes env vars, validates payload, and persists config', async () => {
      const repository = {
        create: jest.fn().mockResolvedValue(sampleRow),
      };
      const configService = {
        sanitizeEnvironmentVariables: jest.fn().mockReturnValue({
          environmentVariables: sampleRow.environmentVariables,
          envDefaultValues: sampleRow.envDefaultValues,
        }),
        sanitizeServiceTabs: jest.fn().mockReturnValue([]),
        validateProvisioningPayload: jest.fn(),
        getOrderFields: jest.fn(),
      };
      const controller = await createModule(repository, configService);
      const result = await controller.create({
        key: 'my-app',
        name: 'My App',
        dockerImage: 'nginx:alpine',
        environmentVariables: [{ key: 'API_KEY', label: 'API Key', showInOrderForm: true }],
        defaultValues: { API_KEY: 'secret' },
      } as any);

      expect(configService.sanitizeEnvironmentVariables).toHaveBeenCalled();
      expect(configService.sanitizeServiceTabs).toHaveBeenCalled();
      expect(configService.validateProvisioningPayload).toHaveBeenCalledWith(
        expect.objectContaining({ provisioningMode: 'simple', dockerImage: 'nginx:alpine' }),
      );
      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          key: 'my-app',
          name: 'My App',
          provisioningMode: 'simple',
          serviceTabs: [],
          isActive: true,
        }),
      );
      expect(result.defaultValues).toEqual({ API_KEY: 'secret' });
    });
  });

  describe('update', () => {
    it('merges env defaults and validates merged payload', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue(sampleRow),
        update: jest.fn().mockResolvedValue({ ...sampleRow, name: 'Renamed' }),
      };
      const configService = {
        sanitizeEnvironmentVariables: jest.fn().mockReturnValue({
          environmentVariables: sampleRow.environmentVariables,
          envDefaultValues: sampleRow.envDefaultValues,
        }),
        validateProvisioningPayload: jest.fn(),
        getOrderFields: jest.fn(),
        assertNotReferencedByActivePlans: jest.fn().mockResolvedValue(undefined),
      };
      const controller = await createModule(repository, configService);
      const result = await controller.update('cfg-1', { name: 'Renamed' } as any);

      expect(repository.update).toHaveBeenCalledWith('cfg-1', { name: 'Renamed' });
      expect(configService.validateProvisioningPayload).toHaveBeenCalled();
      expect(result.name).toBe('Renamed');
    });

    it('updates environment variables when defaults change', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue(sampleRow),
        update: jest.fn().mockResolvedValue(sampleRow),
      };
      const configService = {
        sanitizeEnvironmentVariables: jest.fn().mockReturnValue({
          environmentVariables: [{ key: 'API_KEY', label: 'API Key', showInOrderForm: true, hasDefault: true }],
          envDefaultValues: { API_KEY: 'new-secret' },
        }),
        validateProvisioningPayload: jest.fn(),
        getOrderFields: jest.fn(),
        assertNotReferencedByActivePlans: jest.fn().mockResolvedValue(undefined),
      };
      const controller = await createModule(repository, configService);

      await controller.update('cfg-1', { defaultValues: { API_KEY: 'new-secret' } } as any);

      expect(configService.sanitizeEnvironmentVariables).toHaveBeenCalled();
      expect(repository.update).toHaveBeenCalledWith(
        'cfg-1',
        expect.objectContaining({
          envDefaultValues: { API_KEY: 'new-secret' },
        }),
      );
    });

    it('blocks deactivation when referenced by active plans', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue(sampleRow),
        update: jest.fn(),
      };
      const configService = {
        sanitizeEnvironmentVariables: jest.fn(),
        validateProvisioningPayload: jest.fn(),
        getOrderFields: jest.fn(),
        assertNotReferencedByActivePlans: jest.fn().mockRejectedValue(new Error('referenced')),
      };
      const controller = await createModule(repository, configService);

      await expect(controller.update('cfg-1', { isActive: false } as any)).rejects.toThrow('referenced');
      expect(configService.assertNotReferencedByActivePlans).toHaveBeenCalledWith('cfg-1');
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('allows deactivation when config is already inactive', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue({ ...sampleRow, isActive: false }),
        update: jest.fn().mockResolvedValue({ ...sampleRow, isActive: false }),
      };
      const configService = {
        sanitizeEnvironmentVariables: jest.fn(),
        validateProvisioningPayload: jest.fn(),
        getOrderFields: jest.fn(),
        assertNotReferencedByActivePlans: jest.fn(),
      };
      const controller = await createModule(repository, configService);

      await controller.update('cfg-1', { isActive: false } as any);

      expect(configService.assertNotReferencedByActivePlans).not.toHaveBeenCalled();
      expect(repository.update).toHaveBeenCalledWith('cfg-1', { isActive: false });
    });
  });

  describe('compatibleOsImages', () => {
    const updateConfigService = () => ({
      sanitizeEnvironmentVariables: jest.fn(),
      validateProvisioningPayload: jest.fn(),
      getOrderFields: jest.fn(),
      assertNotReferencedByActivePlans: jest.fn().mockResolvedValue(undefined),
    });

    it('create normalizes the list and maps it in the response', async () => {
      const repository = {
        create: jest.fn().mockImplementation(async (row: Record<string, unknown>) => ({ ...sampleRow, ...row })),
      };
      const configService = {
        sanitizeEnvironmentVariables: jest.fn().mockReturnValue({ environmentVariables: [], envDefaultValues: {} }),
        sanitizeServiceTabs: jest.fn().mockReturnValue([]),
        validateProvisioningPayload: jest.fn(),
        getOrderFields: jest.fn(),
      };
      const controller = await createModule(repository, configService);
      const result = await controller.create({
        key: 'my-app',
        name: 'My App',
        dockerImage: 'nginx:alpine',
        compatibleOsImages: [' Ubuntu>=24.04 ', 'ubuntu>=24.04', 'DEBIAN-*'],
      } as never);

      expect(repository.create).toHaveBeenCalledWith(
        expect.objectContaining({ compatibleOsImages: ['ubuntu>=24.04', 'debian-*'] }),
      );
      expect(result.compatibleOsImages).toEqual(['ubuntu>=24.04', 'debian-*']);
    });

    it('create defaults to an empty list and maps missing rows to []', async () => {
      const repository = { create: jest.fn().mockResolvedValue(sampleRow) };
      const configService = {
        sanitizeEnvironmentVariables: jest.fn().mockReturnValue({ environmentVariables: [], envDefaultValues: {} }),
        sanitizeServiceTabs: jest.fn().mockReturnValue([]),
        validateProvisioningPayload: jest.fn(),
        getOrderFields: jest.fn(),
      };
      const controller = await createModule(repository, configService);
      const result = await controller.create({ key: 'my-app', name: 'My App', dockerImage: 'nginx:alpine' } as never);

      expect(repository.create).toHaveBeenCalledWith(expect.objectContaining({ compatibleOsImages: [] }));
      expect(result.compatibleOsImages).toEqual([]);
    });

    it('create rejects an invalid pattern with 400', async () => {
      const repository = { create: jest.fn() };
      const configService = {
        sanitizeEnvironmentVariables: jest.fn().mockReturnValue({ environmentVariables: [], envDefaultValues: {} }),
        sanitizeServiceTabs: jest.fn().mockReturnValue([]),
        validateProvisioningPayload: jest.fn(),
        getOrderFields: jest.fn(),
      };
      const controller = await createModule(repository, configService);

      await expect(
        controller.create({
          key: 'my-app',
          name: 'My App',
          dockerImage: 'nginx:alpine',
          compatibleOsImages: ['ubuntu 24.04!'],
        } as never),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.create).not.toHaveBeenCalled();
    });

    it('update rejects an invalid pattern with 400 before storing', async () => {
      const repository = { findByIdOrThrow: jest.fn().mockResolvedValue(sampleRow), update: jest.fn() };
      const validation = { assertActivePlansStillValid: jest.fn() };
      const controller = await createModule(repository, updateConfigService(), validation);

      await expect(controller.update('cfg-1', { compatibleOsImages: ['ubuntu>>24'] } as never)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(validation.assertActivePlansStillValid).not.toHaveBeenCalled();
      expect(repository.update).not.toHaveBeenCalled();
    });

    it('update revalidates active plans using the script with the new list as override', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue({ ...sampleRow, compatibleOsImages: [] }),
        update: jest.fn().mockResolvedValue(sampleRow),
      };
      const validation = { assertActivePlansStillValid: jest.fn().mockResolvedValue(undefined) };
      const controller = await createModule(repository, updateConfigService(), validation);

      await controller.update('cfg-1', { compatibleOsImages: ['Ubuntu>=26.04'] } as never);

      expect(validation.assertActivePlansStillValid).toHaveBeenCalledTimes(1);
      const [filter, overrides] = validation.assertActivePlansStillValid.mock.calls[0];

      expect(overrides).toEqual({ scripts: new Map([['cfg-1', ['ubuntu>=26.04']]]) });
      expect(filter({ providerConfigDefaults: { service: 'custom', scriptId: 'cfg-1' } })).toBe(true);
      expect(filter({ providerConfigDefaults: { service: 'custom', scriptId: 'other' } })).toBe(false);
      expect(filter({ providerConfigDefaults: {} })).toBe(false);
      expect(repository.update).toHaveBeenCalledWith(
        'cfg-1',
        expect.objectContaining({ compatibleOsImages: ['ubuntu>=26.04'] }),
      );
    });

    it('update skips revalidation when the list is unchanged (order and case insensitive)', async () => {
      const repository = {
        findByIdOrThrow: jest
          .fn()
          .mockResolvedValue({ ...sampleRow, compatibleOsImages: ['ubuntu>=24.04', 'debian-12'] }),
        update: jest.fn().mockResolvedValue(sampleRow),
      };
      const validation = { assertActivePlansStillValid: jest.fn() };
      const controller = await createModule(repository, updateConfigService(), validation);

      await controller.update('cfg-1', { compatibleOsImages: ['DEBIAN-12', 'ubuntu>=24.04'] } as never);

      expect(validation.assertActivePlansStillValid).not.toHaveBeenCalled();
      expect(repository.update).toHaveBeenCalledWith(
        'cfg-1',
        expect.objectContaining({ compatibleOsImages: ['debian-12', 'ubuntu>=24.04'] }),
      );
    });

    it('update does not touch the list or revalidate when it is omitted', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue({ ...sampleRow, compatibleOsImages: ['ubuntu-*'] }),
        update: jest.fn().mockResolvedValue(sampleRow),
      };
      const validation = { assertActivePlansStillValid: jest.fn() };
      const controller = await createModule(repository, updateConfigService(), validation);

      await controller.update('cfg-1', { name: 'Renamed' } as never);

      expect(validation.assertActivePlansStillValid).not.toHaveBeenCalled();
      expect(repository.update).toHaveBeenCalledWith('cfg-1', { name: 'Renamed' });
    });

    it('update propagates a revalidation failure and does not store', async () => {
      const repository = {
        findByIdOrThrow: jest.fn().mockResolvedValue({ ...sampleRow, compatibleOsImages: [] }),
        update: jest.fn(),
      };
      const validation = {
        assertActivePlansStillValid: jest.fn().mockRejectedValue(new BadRequestException('Plan "Pro": no image')),
      };
      const controller = await createModule(repository, updateConfigService(), validation);

      await expect(controller.update('cfg-1', { compatibleOsImages: ['debian-*'] } as never)).rejects.toThrow(
        'Plan "Pro": no image',
      );
      expect(repository.update).not.toHaveBeenCalled();
    });
  });

  describe('remove', () => {
    it('asserts plan references before delete', async () => {
      const repository = { delete: jest.fn().mockResolvedValue(undefined) };
      const configService = {
        assertNotReferencedByActivePlans: jest.fn().mockResolvedValue(undefined),
        getOrderFields: jest.fn(),
      };
      const controller = await createModule(repository, configService);

      await controller.remove('cfg-1');

      expect(configService.assertNotReferencedByActivePlans).toHaveBeenCalledWith('cfg-1');
      expect(repository.delete).toHaveBeenCalledWith('cfg-1');
    });
  });
});
