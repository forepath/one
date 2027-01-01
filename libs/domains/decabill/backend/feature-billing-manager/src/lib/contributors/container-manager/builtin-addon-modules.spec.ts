import { createBuiltinAddonModules } from './builtin-addon-modules';

describe('createBuiltinAddonModules', () => {
  it('registers collect-stats when a collect service is provided', () => {
    const collectService = { collectTenant: jest.fn().mockResolvedValue(undefined) };
    const modules = createBuiltinAddonModules({ collectService: collectService as never });
    const cm = modules.find((module) => module.key === 'container-manager');

    expect(cm?.jobs).toEqual([
      expect.objectContaining({
        key: 'collect-stats',
        intervalMs: 60_000,
      }),
    ]);
  });

  it('omits jobs when no collect service is provided', () => {
    const modules = createBuiltinAddonModules();
    const cm = modules.find((module) => module.key === 'container-manager');

    expect(cm?.jobs).toEqual([]);
  });

  it('is an integrated add-on with a catalog seed (no plan hook)', () => {
    const cm = createBuiltinAddonModules().find((module) => module.key === 'container-manager');

    expect(cm?.integratedCatalogAddon).toEqual(
      expect.objectContaining({ key: 'container-manager', name: 'Containers' }),
    );
    expect(cm?.onPlanSaved).toBeUndefined();
  });

  describe('swarms', () => {
    const swarms = {
      swarmOfService: jest.fn(),
      forgetService: jest.fn(),
      isVisible: jest.fn(async (userId?: string) => userId === 'user-1'),
    };
    const swarmReconciler = { reconcileTenant: jest.fn(), leaveForTeardown: jest.fn() };
    const module = () =>
      createBuiltinAddonModules({ swarms: swarms as never, swarmReconciler: swarmReconciler as never })[0]!;
    const ctx = { subscriptionId: 'sub-1', subscriptionItemId: 'item-1' };

    it('keeps the add-on on servers that are part of a swarm', async () => {
      swarms.swarmOfService.mockResolvedValueOnce({ id: 'swarm-1', name: 'prod' }).mockResolvedValueOnce(null);

      expect(await module().guards?.canDeactivate?.(ctx as never)).toMatchObject({
        allowed: false,
        code: 'CONTAINER_SWARM_IN_USE',
      });
      expect(await module().guards?.canDeactivate?.(ctx as never)).toEqual({ allowed: true });
    });

    it('works without Interconnect but names it as optional, and reconciles every minute', () => {
      expect(module().optionalModules).toEqual([{ moduleKey: 'interconnect' }]);
      expect(module().requiredModules).toBeUndefined();
      expect(module().jobs).toEqual([expect.objectContaining({ key: 'reconcile-swarms', intervalMs: 60_000 })]);
    });

    it('offers the Swarms pages to customers who can have one, and to admins', async () => {
      const entries = module().navigationEntries ?? [];

      expect(entries.map(({ id, area }) => [id, area])).toEqual([
        ['swarms', 'customer'],
        ['swarms', 'admin'],
      ]);
      expect(await entries[0]?.isVisible?.({ userId: 'user-1' } as never)).toBe(true);
      expect(await entries[0]?.isVisible?.({ userId: 'user-2' } as never)).toBe(false);
    });

    it('leaves the swarm when the service ends and forgets plans when only the add-on goes', async () => {
      await module().teardown?.({ ...ctx, teardownReason: 'subscription-teardown' } as never);
      expect(swarmReconciler.leaveForTeardown).toHaveBeenCalledWith('item-1');
      expect(swarms.forgetService).not.toHaveBeenCalled();

      await module().teardown?.({ ...ctx, teardownReason: 'addon-removed' } as never);
      expect(swarms.forgetService).toHaveBeenCalledWith('item-1');
    });
  });
});
