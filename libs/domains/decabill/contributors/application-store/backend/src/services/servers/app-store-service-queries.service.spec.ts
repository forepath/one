import { AppStoreServiceQueriesService } from './app-store-service-queries.service';

describe('AppStoreServiceQueriesService', () => {
  const setup = () => {
    const installations = {
      listByItem: jest.fn(async () => [
        { name: 'one', bindings: { http: { web: { enabled: true, kind: 'service' } } } },
      ]),
      listByUser: jest.fn(async () => []),
      listAll: jest.fn(async () => []),
    };
    const service = {
      subscription: { id: 'sub' },
      item: { id: 'item' },
      modules: { dnsManager: true, networkManager: false, interconnect: false },
    };
    const access = {
      assertService: jest.fn(async () => service),
      serviceFqdn: jest.fn(async () => 'web.example.net'),
      activeModules: jest.fn(async () => new Set(['network-manager'])),
    };
    const services = {
      findLiveProvisionedWithActiveModule: jest.fn(async () => [
        { id: 'a', subscriptionId: 'sub', configSnapshot: { osImage: 'ubuntu-24.04' } },
        { id: 'b', subscriptionId: 'sub', displayName: 'Mail', configSnapshot: { osImage: 'debian-12' } },
        { id: 'c', subscriptionId: 'sub', suspendedAt: new Date() },
      ]),
    };
    const dns = {
      overview: jest.fn(async () => ({
        grants: [
          { id: 'g1', root: 'example.com', writable: true, zone: { kind: 'customer', status: 'active' } },
          { id: 'g2', root: 'example.org', writable: false, zone: { kind: 'customer', status: 'active' } },
        ],
      })),
    };
    const checks = { require: jest.fn(async () => ({ id: 'app' })) };
    const views = { toDtos: jest.fn(async () => []), toDto: jest.fn(async () => ({ id: 'app' })) };
    const queries = new AppStoreServiceQueriesService(
      installations as never,
      { listRecentByInstallation: async () => [] } as never,
      access as never,
      { requireVersion: async () => ({ manifest: { compatibleOsImages: ['ubuntu-*'] } }) } as never,
      { randomHostnamesAvailable: async () => true } as never,
      services as never,
      { load: async () => ({ addresses: [], networks: [], resources: null }) } as never,
      checks as never,
      views as never,
      dns as never,
    );

    return { installations, access, dns, checks, views, service, queries };
  };
  const actor = { userId: 'user' };

  it('shows the applications of a service with what an installation can use', async () => {
    await expect(setup().queries.overview('sub', 'item', actor)).resolves.toMatchObject({
      installations: [],
      serviceFqdn: 'web.example.net',
      serviceHostnameUsedBy: 'one',
      dnsGrants: [{ id: 'g1', root: 'example.com', zoneKind: 'customer', zoneStatus: 'active' }],
      randomHostnames: true,
      modules: { dnsManager: true },
    });
  });

  it('has no domains without the DNS add-on, or when it does not answer', async () => {
    const { dns, queries, service } = setup();

    dns.overview.mockRejectedValue(new Error('down'));
    await expect(queries.writableDomains(service as never, actor)).resolves.toEqual([]);
    dns.overview.mockClear();
    await expect(queries.writableDomains({ modules: {} } as never, actor)).resolves.toEqual([]);
    expect(dns.overview).not.toHaveBeenCalled();
  });

  it('checks the service before anything is shown', async () => {
    const { access, checks, queries, views } = setup();

    await queries.get('sub', 'item', 'app', actor, { reveal: true });
    expect(views.toDto).toHaveBeenCalledWith({ id: 'app' }, true);
    await expect(queries.hostOptionsOf('sub', 'item', actor)).resolves.toHaveProperty('suggestedName');

    access.assertService.mockRejectedValue(new Error('not yours'));
    checks.require.mockClear();
    await expect(queries.get('sub', 'item', 'app', actor)).rejects.toThrow('not yours');
    await expect(queries.operations('sub', 'item', 'app', actor)).rejects.toThrow('not yours');
    await expect(queries.hostOptionsOf('sub', 'item', actor)).rejects.toThrow('not yours');
    expect(checks.require).not.toHaveBeenCalled();
  });

  it('lists services the customer can install on, and which ones fit', async () => {
    const { access, queries } = setup();

    await expect(queries.targets('user', { repositoryId: 'r', app: 'shop', version: '1.0.0' })).resolves.toEqual([
      expect.objectContaining({ itemId: 'a', label: 'web.example.net', compatible: true }),
      expect.objectContaining({ itemId: 'b', label: 'Mail', compatible: false }),
    ]);
    expect(access.activeModules).toHaveBeenCalledTimes(1);
  });
});
