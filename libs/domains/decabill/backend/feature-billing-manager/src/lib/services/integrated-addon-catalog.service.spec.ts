import { QueryFailedError } from 'typeorm';

import type { AddonEntity } from '../entities/addon.entity';

import type { BillingAddonModule } from './addon-module-registry.service';
import { IntegratedAddonCatalogService } from './integrated-addon-catalog.service';

const integratedModule = {
  key: 'dns-manager',
  displayName: 'DNS Manager',
  integratedCatalogAddon: { key: 'dns-manager', name: 'DNS Manager', description: 'DNS' },
  provision: jest.fn(),
  teardown: jest.fn(),
  collectMeters: jest.fn(),
} as unknown as BillingAddonModule;
const plainModule = { key: 'plugin', displayName: 'Plugin', provision: jest.fn(), teardown: jest.fn() } as never;

function addon(overrides: Partial<AddonEntity>): AddonEntity {
  return {
    id: 'a1',
    key: 'dns-manager',
    moduleKey: 'dns-manager',
    implementationType: 'module',
    isActive: true,
    isIntegrated: false,
    ...overrides,
  } as AddonEntity;
}

function createService(options: { existing?: AddonEntity[]; keyTaken?: boolean; createError?: unknown } = {}) {
  const addonsRepository = {
    findByModuleKey: jest.fn().mockResolvedValue(options.existing ?? []),
    findByKey: jest.fn().mockResolvedValue(options.keyTaken ? addon({ key: 'dns-manager', moduleKey: null }) : null),
    create: options.createError
      ? jest.fn().mockRejectedValue(options.createError)
      : jest.fn(async (row: Partial<AddonEntity>) => ({ id: 'new', ...row })),
    update: jest.fn(async (id: string, patch: Partial<AddonEntity>) => ({ ...addon({ id }), ...patch })),
  };
  const registry = {
    list: jest.fn().mockReturnValue([integratedModule, plainModule]),
    get: jest.fn((key: string) =>
      key === 'dns-manager' ? integratedModule : key === 'plugin' ? plainModule : undefined,
    ),
  };
  const addonService = {
    resolveConfigForWrite: jest.fn().mockReturnValue({
      configSchema: { environmentVariables: [{ key: 'DNS_RECORD_QUOTA' }] },
      configDefaultValues: { DNS_RECORD_QUOTA: '50' },
    }),
  };
  const meterService = { syncAddonModuleMeters: jest.fn().mockResolvedValue([]) };
  const tenants = { getConfiguredTenants: jest.fn().mockReturnValue(['t1', 't2']) };
  const notifications = { publishCatalogAddon: jest.fn() };
  const service = new IntegratedAddonCatalogService(
    addonsRepository as never,
    registry as never,
    addonService as never,
    meterService as never,
    tenants as never,
    notifications as never,
  );

  return { service, addonsRepository, registry, addonService, meterService, tenants, notifications };
}

describe('IntegratedAddonCatalogService', () => {
  it('creates the catalog add-on of an integrated module (active, integrated, module config)', async () => {
    const { service, addonsRepository, meterService, notifications } = createService();
    const [row] = await service.ensureForTenant();

    expect(addonsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        key: 'dns-manager',
        name: 'DNS Manager',
        implementationType: 'module',
        moduleKey: 'dns-manager',
        isActive: true,
        isIntegrated: true,
        basePrice: '0',
        configDefaultValues: { DNS_RECORD_QUOTA: '50' },
      }),
    );
    expect(addonsRepository.create).toHaveBeenCalledTimes(1);
    expect(meterService.syncAddonModuleMeters).toHaveBeenCalledWith(row);
    expect(notifications.publishCatalogAddon).toHaveBeenCalledWith('addon.created', row);
  });

  it('leaves an integrated, active add-on untouched', async () => {
    const { service, addonsRepository } = createService({ existing: [addon({ isIntegrated: true })] });

    await service.ensureForTenant();

    expect(addonsRepository.create).not.toHaveBeenCalled();
    expect(addonsRepository.update).not.toHaveBeenCalled();
  });

  it('brings outdated field definitions of a module up to date and keeps the defaults', async () => {
    const { service, addonsRepository, registry } = createService({
      existing: [addon({ isIntegrated: true, configSchema: { environmentVariables: [{ key: 'OLD' }] } })],
    });

    registry.list.mockReturnValue([{ ...integratedModule, configFields: [{ key: 'DNS_RECORD_QUOTA' }] }]);
    addonsRepository.findByModuleKey.mockResolvedValueOnce([
      addon({ isIntegrated: true, configSchema: { environmentVariables: [{ key: 'DNS_RECORD_QUOTA' }] } }),
    ]);

    await service.ensureForTenant();
    expect(addonsRepository.update).not.toHaveBeenCalled();

    await service.ensureForTenant();
    expect(addonsRepository.update).toHaveBeenCalledWith('a1', {
      isIntegrated: true,
      isActive: true,
      configSchema: { environmentVariables: [{ key: 'DNS_RECORD_QUOTA' }] },
    });
  });

  it('re-activates an integrated add-on that was deactivated outside the API', async () => {
    const { service, addonsRepository } = createService({ existing: [addon({ isIntegrated: true, isActive: false })] });

    await service.ensureForTenant();

    expect(addonsRepository.update).toHaveBeenCalledWith('a1', { isIntegrated: true, isActive: true });
  });

  it('adopts the existing add-on with the declared key before older ones, keeping its configuration', async () => {
    const { service, addonsRepository } = createService({
      existing: [addon({ id: 'old', key: 'my-dns' }), addon({ id: 'keyed', key: 'dns-manager', isActive: false })],
    });

    await service.ensureForTenant();

    expect(addonsRepository.update).toHaveBeenCalledWith('keyed', { isIntegrated: true, isActive: true });
    expect(addonsRepository.create).not.toHaveBeenCalled();
  });

  it('adopts the oldest add-on of the module when none has the declared key', async () => {
    const { service, addonsRepository } = createService({
      existing: [addon({ id: 'old', key: 'my-dns' }), addon({ id: 'newer', key: 'other-dns' })],
    });

    await service.ensureForTenant();

    expect(addonsRepository.update).toHaveBeenCalledWith('old', { isIntegrated: true, isActive: true });
  });

  it('uses a suffixed key when the declared key belongs to an unrelated add-on', async () => {
    const { service, addonsRepository } = createService({ keyTaken: true });

    await service.ensureForTenant();

    expect(addonsRepository.create).toHaveBeenCalledWith(expect.objectContaining({ key: 'dns-manager-integrated' }));
  });

  it('returns the add-on a concurrent process registered first', async () => {
    const { service, addonsRepository } = createService({
      createError: new QueryFailedError('INSERT', [], Object.assign(new Error('duplicate'), { code: '23505' })),
    });
    const concurrent = addon({ id: 'other', isIntegrated: true });

    addonsRepository.findByModuleKey.mockResolvedValueOnce([]).mockResolvedValueOnce([concurrent]);

    await expect(service.ensureForTenant()).resolves.toEqual([concurrent]);
  });

  it('registers for every configured tenant and isolates tenant failures', async () => {
    const { service, addonsRepository } = createService();

    addonsRepository.findByModuleKey.mockRejectedValueOnce(new Error('db down')).mockResolvedValue([]);

    await service.ensureAllTenants();

    expect(addonsRepository.findByModuleKey).toHaveBeenCalledTimes(2);
    expect(addonsRepository.create).toHaveBeenCalledTimes(1);
  });

  it('only registers in the process that runs migrations', async () => {
    const previous = process.env['QUEUE_ROLE'];
    const { service, addonsRepository } = createService();

    process.env['QUEUE_ROLE'] = 'worker';

    try {
      await service.onApplicationBootstrap();
    } finally {
      if (previous === undefined) delete process.env['QUEUE_ROLE'];
      else process.env['QUEUE_ROLE'] = previous;
    }

    expect(addonsRepository.findByModuleKey).not.toHaveBeenCalled();
  });

  it('knows which module keys are integrated', () => {
    const { service } = createService();

    expect(service.isIntegratedModule('dns-manager')).toBe(true);
    expect(service.isIntegratedModule('plugin')).toBe(false);
    expect(service.isIntegratedModule(null)).toBe(false);
  });
});
