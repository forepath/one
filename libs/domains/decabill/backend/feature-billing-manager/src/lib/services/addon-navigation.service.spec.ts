import type { AddonNavigationEntryDefinition } from '../utils/addon-navigation.utils';

import { AddonModuleRegistryService, type BillingAddonModule } from './addon-module-registry.service';
import { ADDON_NAVIGATION_VISIBILITY_TIMEOUT_MS, AddonNavigationService } from './addon-navigation.service';

function moduleWith(key: string, navigationEntries: AddonNavigationEntryDefinition[]): BillingAddonModule {
  return {
    key,
    displayName: key,
    navigationEntries,
    provision: jest.fn(),
    teardown: jest.fn(),
  };
}

describe('AddonNavigationService', () => {
  const subscriptionAddonsRepository = {
    findActiveModuleKeysForUser: jest.fn(),
    findActiveModuleKeysInTenant: jest.fn(),
  };
  const addonsRepository = { findByModuleKey: jest.fn() };
  let registry: AddonModuleRegistryService;
  let service: AddonNavigationService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
    registry = new AddonModuleRegistryService();
    service = new AddonNavigationService(registry, subscriptionAddonsRepository as never, addonsRepository as never);
    subscriptionAddonsRepository.findActiveModuleKeysForUser.mockResolvedValue([]);
    subscriptionAddonsRepository.findActiveModuleKeysInTenant.mockImplementation(async (keys: string[]) => [...keys]);
    addonsRepository.findByModuleKey.mockResolvedValue([]);
  });

  it('returns empty areas without contributing modules (no lookups)', async () => {
    registry.register({ key: 'plain', displayName: 'Plain', provision: jest.fn(), teardown: jest.fn() });

    await expect(service.resolveForUser({ userId: 'u-1', isAdmin: true })).resolves.toEqual({
      customer: [],
      admin: [],
    });
    expect(subscriptionAddonsRepository.findActiveModuleKeysForUser).not.toHaveBeenCalled();
    expect(addonsRepository.findByModuleKey).not.toHaveBeenCalled();
  });

  it('shows a customer entry by default only when the user has the module active', async () => {
    registry.register(
      moduleWith('mesh', [{ id: 'networks', area: 'customer', label: 'Networks', icon: 'diagram-3', order: 10 }]),
    );
    subscriptionAddonsRepository.findActiveModuleKeysForUser.mockResolvedValueOnce(['mesh']);

    await expect(service.resolveForUser({ userId: 'u-1', isAdmin: false })).resolves.toEqual({
      customer: [
        { id: 'networks', label: 'Networks', icon: 'diagram-3', order: 10, moduleKey: 'mesh', moduleName: 'mesh' },
      ],
      admin: [],
    });
    expect(subscriptionAddonsRepository.findActiveModuleKeysForUser).toHaveBeenCalledWith('u-1', ['mesh']);

    subscriptionAddonsRepository.findActiveModuleKeysForUser.mockResolvedValueOnce([]);
    await expect(service.resolveForUser({ userId: 'u-2', isAdmin: false })).resolves.toEqual({
      customer: [],
      admin: [],
    });
  });

  it('never resolves admin entries for customers, even with a permissive rule', async () => {
    const isVisible = jest.fn().mockResolvedValue(true);

    registry.register(
      moduleWith('mesh', [
        { id: 'networks', area: 'admin', label: 'Networks', icon: 'diagram-3', order: 10, isVisible },
      ]),
    );

    await expect(service.resolveForUser({ userId: 'u-1', isAdmin: false })).resolves.toEqual({
      customer: [],
      admin: [],
    });
    expect(isVisible).not.toHaveBeenCalled();
    expect(addonsRepository.findByModuleKey).not.toHaveBeenCalled();
  });

  it('shows an admin entry by default only while an active catalog add-on of the module exists and is in use', async () => {
    registry.register(
      moduleWith('mesh', [{ id: 'networks', area: 'admin', label: 'Networks', icon: 'diagram-3', order: 10 }]),
    );
    addonsRepository.findByModuleKey.mockResolvedValueOnce([{ isActive: false }, { isActive: true }]);

    const visible = await service.resolveForUser({ userId: 'admin-1', isAdmin: true });

    expect(visible.admin.map((entry) => entry.id)).toEqual(['networks']);
    expect(addonsRepository.findByModuleKey).toHaveBeenCalledWith('mesh');

    addonsRepository.findByModuleKey.mockResolvedValueOnce([{ isActive: false }]);
    await expect(service.resolveForUser({ userId: 'admin-1', isAdmin: true })).resolves.toEqual({
      customer: [],
      admin: [],
    });
  });

  it('hides an admin entry while no service of the tenant uses the module (integrated add-ons are always active)', async () => {
    registry.register(
      moduleWith('mesh', [{ id: 'networks', area: 'admin', label: 'Networks', icon: 'diagram-3', order: 10 }]),
    );
    addonsRepository.findByModuleKey.mockResolvedValueOnce([{ isActive: true }]);
    subscriptionAddonsRepository.findActiveModuleKeysInTenant.mockResolvedValueOnce([]);

    await expect(service.resolveForUser({ userId: 'admin-1', isAdmin: true })).resolves.toEqual({
      customer: [],
      admin: [],
    });
    expect(subscriptionAddonsRepository.findActiveModuleKeysInTenant).toHaveBeenCalledWith(['mesh']);
  });

  it('uses the module rule instead of the default and passes the user context', async () => {
    const isVisible = jest.fn().mockResolvedValue(true);

    registry.register(
      moduleWith('mesh', [
        { id: 'networks', area: 'customer', label: 'Networks', icon: 'diagram-3', order: 1, isVisible },
      ]),
    );

    const result = await service.resolveForUser({ userId: 'u-1', isAdmin: false });

    expect(result.customer).toHaveLength(1);
    expect(isVisible).toHaveBeenCalledWith({ userId: 'u-1', isAdmin: false });
    expect(subscriptionAddonsRepository.findActiveModuleKeysForUser).not.toHaveBeenCalled();
  });

  it('hides entries whose rule throws or returns a non-true value', async () => {
    registry.register(
      moduleWith('mesh', [
        {
          id: 'broken',
          area: 'customer',
          label: 'Broken',
          icon: 'x',
          order: 1,
          isVisible: () => Promise.reject(new Error('boom')),
        },
        {
          id: 'sync-throw',
          area: 'customer',
          label: 'Sync',
          icon: 'x',
          order: 2,
          isVisible: () => {
            throw new Error('sync');
          },
        },
        {
          id: 'truthy',
          area: 'customer',
          label: 'Truthy',
          icon: 'x',
          order: 3,
          isVisible: () => Promise.resolve('yes' as unknown as boolean),
        },
      ]),
    );

    await expect(service.resolveForUser({ userId: 'u-1', isAdmin: false })).resolves.toEqual({
      customer: [],
      admin: [],
    });
  });

  it('hides an entry whose rule exceeds the timeout', async () => {
    jest.useFakeTimers();
    registry.register(
      moduleWith('mesh', [
        {
          id: 'slow',
          area: 'customer',
          label: 'Slow',
          icon: 'hourglass',
          order: 1,
          isVisible: () => new Promise<boolean>(() => undefined),
        },
      ]),
    );

    const pending = service.resolveForUser({ userId: 'u-1', isAdmin: false });

    await jest.advanceTimersByTimeAsync(ADDON_NAVIGATION_VISIBILITY_TIMEOUT_MS + 1);
    await expect(pending).resolves.toEqual({ customer: [], admin: [] });
  });

  it('hides everything when the default lookup fails', async () => {
    registry.register(moduleWith('mesh', [{ id: 'networks', area: 'customer', label: 'N', icon: 'x', order: 1 }]));
    subscriptionAddonsRepository.findActiveModuleKeysForUser.mockRejectedValueOnce(new Error('db down'));

    await expect(service.resolveForUser({ userId: 'u-1', isAdmin: false })).resolves.toEqual({
      customer: [],
      admin: [],
    });
  });

  it('dedupes by area and id (first registered module wins), skips invalid entries and sorts by order then id', async () => {
    registry.register(
      moduleWith('first', [
        { id: 'shared', area: 'customer', label: ' First ', icon: 'a', order: 20 },
        { id: 'zeta', area: 'customer', label: 'Zeta', icon: 'z', order: 5 },
        { id: 'Bad Id', area: 'customer', label: 'Bad', icon: 'x', order: 1 },
        { id: 'bad-icon', area: 'customer', label: 'Bad', icon: 'bi bi-x"', order: 1 },
        { id: 'bad-area', area: 'other' as never, label: 'Bad', icon: 'x', order: 1 },
        { id: 'bad-order', area: 'customer', label: 'Bad', icon: 'x', order: Number.NaN },
      ]),
    );
    registry.register(
      moduleWith('second', [
        { id: 'shared', area: 'customer', label: 'Second', icon: 'b', order: 1 },
        { id: 'alpha', area: 'customer', label: 'Alpha', icon: 'a', order: 5 },
        { id: 'shared', area: 'admin', label: 'Admin shared', icon: 'b', order: 1 },
      ]),
    );
    subscriptionAddonsRepository.findActiveModuleKeysForUser.mockResolvedValue(['first', 'second']);
    addonsRepository.findByModuleKey.mockResolvedValue([{ isActive: true }]);

    const result = await service.resolveForUser({ userId: 'admin-1', isAdmin: true });

    expect(result.customer).toEqual([
      { id: 'alpha', label: 'Alpha', icon: 'a', order: 5, moduleKey: 'second', moduleName: 'second' },
      { id: 'zeta', label: 'Zeta', icon: 'z', order: 5, moduleKey: 'first', moduleName: 'first' },
      { id: 'shared', label: 'First', icon: 'a', order: 20, moduleKey: 'first', moduleName: 'first' },
    ]);
    expect(result.admin).toEqual([
      { id: 'shared', label: 'Admin shared', icon: 'b', order: 1, moduleKey: 'second', moduleName: 'second' },
    ]);
    expect(subscriptionAddonsRepository.findActiveModuleKeysForUser).toHaveBeenCalledWith('admin-1', [
      'first',
      'second',
    ]);
  });
});
