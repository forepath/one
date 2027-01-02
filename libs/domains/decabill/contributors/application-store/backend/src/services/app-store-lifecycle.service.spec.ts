import { AppStoreLifecycleService } from './app-store-lifecycle.service';

describe('AppStoreLifecycleService', () => {
  it('keeps the add-on on a server that receives the web addresses of a swarm', async () => {
    const webEntry = { serverGoes: jest.fn(async () => undefined) };
    const lifecycle = new AppStoreLifecycleService(
      { listBySubscription: jest.fn(async () => []) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      undefined,
      { listAll: jest.fn(async () => [{ servers: [{ subscriptionId: 'sub-1', itemId: 'item-1' }] }]) } as never,
      webEntry as never,
    );
    const guard = (subscriptionId: string) =>
      lifecycle.canDeactivate({
        subscriptionId,
        addonId: 'x',
        moduleKey: 'application-store',
        activeModuleKeys: [],
        phase: 'config-change',
      });

    await expect(guard('sub-1')).resolves.toMatchObject({ allowed: false, code: 'APP_STORE_DEPENDENCY_IN_USE' });
    await expect(guard('sub-2')).resolves.toEqual({ allowed: true });
  });

  it('refuses removing the add-on while applications are installed (the ingress alone does not count)', async () => {
    const rows = [
      { id: 'a', subscriptionItemId: 'item-1', role: 'ingress', name: 'ingress' },
      { id: 'b', subscriptionItemId: 'item-1', role: 'app', name: 'cache' },
    ];
    const lifecycle = new AppStoreLifecycleService(
      { listBySubscription: jest.fn(async () => rows) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const guard = {
      subscriptionId: 'sub-1',
      addonId: 'x',
      moduleKey: 'application-store',
      activeModuleKeys: [],
      phase: 'config-change' as const,
    };

    expect(await lifecycle.canDeactivate(guard)).toEqual(
      expect.objectContaining({ allowed: false, message: expect.stringContaining('cache') }),
    );

    rows.pop();
    expect(await lifecycle.canDeactivate(guard)).toEqual({ allowed: true });
  });
});
