import { QueryFailedError } from 'typeorm';

import type { ScriptEntity } from '../entities/script.entity';
import { resetIntegratedStackKeyAliases } from '../utils/scripts/integrated-provisioning-service';

import { IntegratedScriptCatalogService } from './integrated-script-catalog.service';
import { IntegratedStackRegistryService } from './integrated-stack-registry.service';

function script(overrides: Partial<ScriptEntity>): ScriptEntity {
  return {
    id: 's1',
    key: 'agenstra-controller',
    name: 'Agenstra Controller',
    moduleKey: 'agenstra-controller',
    provisioningMode: 'module',
    isActive: true,
    isIntegrated: true,
    ...overrides,
  } as ScriptEntity;
}

function createService(
  options: { existing?: ScriptEntity[]; keyTaken?: boolean; createError?: unknown; integrated?: ScriptEntity[] } = {},
) {
  const registry = new IntegratedStackRegistryService();

  registry.register({
    key: 'agenstra-controller',
    displayName: 'Agenstra Controller',
    description: 'Full stack',
    legacyKeys: ['controller'],
    buildUserData: () => '#!/bin/bash',
  });

  const scriptsRepository = {
    findByModuleKey: jest.fn().mockResolvedValue(options.existing ?? []),
    findIntegrated: jest.fn().mockResolvedValue(options.integrated ?? []),
    findByKey: jest
      .fn()
      .mockResolvedValue(options.keyTaken ? script({ id: 'admin', moduleKey: null, isIntegrated: false }) : null),
    create: options.createError
      ? jest.fn().mockRejectedValue(options.createError)
      : jest.fn(async (row: Partial<ScriptEntity>) => ({ id: 'new', ...row })),
    update: jest.fn(async (id: string, patch: Partial<ScriptEntity>) => ({ ...script({ id }), ...patch })),
  };
  const tenants = { getConfiguredTenants: jest.fn().mockReturnValue(['t1', 't2']) };
  const notifications = { publishScript: jest.fn() };
  const service = new IntegratedScriptCatalogService(
    scriptsRepository as never,
    registry,
    tenants as never,
    notifications as never,
  );

  return { service, scriptsRepository, registry, tenants, notifications };
}

describe('IntegratedScriptCatalogService', () => {
  afterAll(() => {
    resetIntegratedStackKeyAliases();
  });

  it('creates the integrated script of a registered stack (module mode, active, integrated)', async () => {
    const { service, scriptsRepository, notifications } = createService();
    const [row] = await service.ensureForTenant();

    expect(scriptsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'agenstra-controller',
        name: 'Agenstra Controller',
        description: 'Full stack',
        provisioningMode: 'module',
        moduleKey: 'agenstra-controller',
        environmentVariables: [],
        compatibleOsImages: [],
        isActive: true,
        isIntegrated: true,
      }),
    );
    expect(row.isIntegrated).toBe(true);
    expect(notifications.publishScript).toHaveBeenCalledWith('script.created', row);
  });

  it('suffixes the key when an admin script already uses the stack key', async () => {
    const { service, scriptsRepository } = createService({ keyTaken: true });

    await service.ensureForTenant();

    expect(scriptsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'agenstra-controller-integrated', moduleKey: 'agenstra-controller' }),
    );
  });

  it('keeps an existing integrated script untouched', async () => {
    const { service, scriptsRepository, notifications } = createService({ existing: [script({ name: 'Renamed' })] });
    const [row] = await service.ensureForTenant();

    expect(row.name).toBe('Renamed');
    expect(scriptsRepository.create).not.toHaveBeenCalled();
    expect(scriptsRepository.update).not.toHaveBeenCalled();
    expect(notifications.publishScript).not.toHaveBeenCalled();
  });

  it('re-activates and re-flags an existing row of the stack without touching name or children', async () => {
    const { service, scriptsRepository, notifications } = createService({
      existing: [script({ isActive: false, isIntegrated: false, provisioningMode: 'simple' })],
    });

    await service.ensureForTenant();

    expect(scriptsRepository.update).toHaveBeenCalledWith('s1', {
      isIntegrated: true,
      isActive: true,
      provisioningMode: 'module',
    });
    expect(notifications.publishScript).toHaveBeenCalledWith('script.updated', expect.anything());
  });

  it('returns the concurrently registered row on a unique violation', async () => {
    const violation = new QueryFailedError('INSERT', [], Object.assign(new Error('duplicate'), { code: '23505' }));
    const { service, scriptsRepository } = createService({ createError: violation });

    scriptsRepository.findByModuleKey.mockResolvedValueOnce([]).mockResolvedValueOnce([script({ id: 'other' })]);

    const [row] = await service.ensureForTenant();

    expect(row.id).toBe('other');
  });

  it('runs per configured tenant and isolates tenant failures', async () => {
    const { service, scriptsRepository } = createService();

    scriptsRepository.findByModuleKey.mockRejectedValueOnce(new Error('db down')).mockResolvedValue([]);

    await expect(service.ensureAllTenants()).resolves.toBeUndefined();
    expect(scriptsRepository.create).toHaveBeenCalledTimes(1);
  });

  it('resolves stacks with the tenant integrated script names', async () => {
    const { service } = createService({ integrated: [script({ name: ' AI Platform ' })] });
    const labels = await service.labelResolver();

    expect(labels.resolve('controller')?.displayName).toBe('AI Platform');
    expect(labels.resolve('agenstra-controller')?.buildUserData).toBeDefined();
    expect(labels.resolve('unknown')).toBeUndefined();
  });
});
