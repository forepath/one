import { ContainerSwarmServersService } from './container-swarm-servers.service';

describe('ContainerSwarmServersService', () => {
  const services = {
    findByIdAndSubscriptionId: jest.fn(),
    findServiceIdsOfUser: jest.fn(),
    findServicesByIds: jest.fn(),
  };
  const subscriptions = { findById: jest.fn() };
  const addons = { findActiveBySubscriptionId: jest.fn() };
  const host = { runOnHost: jest.fn(), serverIsBack: jest.fn() };
  const servers = new ContainerSwarmServersService(
    services as never,
    subscriptions as never,
    addons as never,
    host as never,
  );
  const active = (...keys: string[]) =>
    keys.map((moduleKey) => ({ status: 'active', addon: { implementationType: 'module', moduleKey } }));
  const item = (overrides: object = {}) => ({
    id: 'item-1',
    provisioningStatus: 'active',
    providerReference: 'srv-1',
    displayName: 'Database',
    ...overrides,
  });

  beforeEach(() => {
    jest.resetAllMocks();
    subscriptions.findById.mockResolvedValue({ id: 'sub-1', status: 'active' });
    services.findByIdAndSubscriptionId.mockResolvedValue(item());
    addons.findActiveBySubscriptionId.mockResolvedValue(active('container-manager', 'interconnect'));
  });

  it('describes a server that can join', async () => {
    await expect(servers.find('sub-1', 'item-1')).resolves.toMatchObject({
      name: 'Database',
      missing: [],
      ending: false,
      endsAt: null,
    });
  });

  it('names everything that is missing', async () => {
    services.findByIdAndSubscriptionId.mockResolvedValue(item({ providerReference: ' ', suspendedAt: new Date() }));
    addons.findActiveBySubscriptionId.mockResolvedValue([]);

    expect((await servers.find('sub-1', 'item-1'))?.missing).toEqual([
      'provisioning',
      'suspended',
      'containers_missing',
      'interconnect_missing',
    ]);
  });

  it('knows when a service ends', async () => {
    const at = new Date();

    subscriptions.findById.mockResolvedValue({ id: 'sub-1', status: 'pending_cancel', currentPeriodEnd: at });

    await expect(servers.find('sub-1', 'item-1')).resolves.toMatchObject({ ending: true, endsAt: at });
  });

  it('finds services that are over only when asked for', async () => {
    subscriptions.findById.mockResolvedValue({ id: 'sub-1', status: 'canceled' });

    await expect(servers.find('sub-1', 'item-1')).resolves.toBeNull();
    await expect(servers.find('sub-1', 'item-1', { ended: true })).resolves.toMatchObject({ name: 'Database' });
  });

  it('maps nodes to their servers and leaves out those that are gone', async () => {
    services.findByIdAndSubscriptionId.mockImplementation(async (id: string) => (id === 'gone' ? null : item({ id })));

    const map = await servers.mapByItemId([
      { subscriptionId: 'sub-1', itemId: 'a' },
      { subscriptionId: 'sub-1', itemId: 'gone' },
    ]);

    expect([...map.keys()]).toEqual(['a']);
  });

  it('lists the servers of a customer', async () => {
    services.findServiceIdsOfUser.mockResolvedValue(['a', 'b']);
    services.findServicesByIds.mockResolvedValue([item({ id: 'b', subscription: { id: 'sub-1', status: 'active' } })]);

    expect((await servers.listByUser('user-1')).map(({ item: { id } }) => id)).toEqual(['b']);
  });

  it('only calls servers deleted that are gone at the provider', async () => {
    const ended = { status: 'canceled' };

    services.findServicesByIds.mockResolvedValue([
      item({ id: 'gone', configSnapshot: { provider: 'hetzner' }, providerReference: null, subscription: ended }),
      item({ id: 'there', configSnapshot: { provider: 'hetzner' }, subscription: ended }),
      item({
        id: 'kept',
        configSnapshot: { provider: 'hetzner' },
        providerReference: null,
        leftInCustomerCloudAt: new Date(),
        subscription: ended,
      }),
      item({
        id: 'live',
        configSnapshot: { provider: 'hetzner' },
        providerReference: null,
        subscription: { status: 'active' },
      }),
    ]);

    await expect(servers.listDeleted('user-1', ['gone', 'gone', 'there', 'kept', 'live'])).resolves.toEqual(
      new Set(['gone']),
    );
  });

  it('tells a server without Docker from one that does not answer', async () => {
    const server = { item: item() } as never;

    host.runOnHost.mockResolvedValueOnce({ code: 127, stdout: '' });
    await expect(servers.probe(server)).resolves.toBe('docker_missing');
    host.runOnHost.mockRejectedValueOnce(new Error('timed out'));
    await expect(servers.probe(server)).resolves.toBeNull();
    host.runOnHost.mockResolvedValueOnce({ code: 0, stdout: '@@info\n{}\n' });
    await expect(servers.probe(server)).resolves.toEqual(expect.any(Object));
  });

  it('passes commands on, with secrets only when they are some', async () => {
    const server = { item: item() } as never;

    await servers.run(server, 'true');
    await servers.run(server, 'true', { timeoutMs: 5, input: 'x', sensitive: true });
    servers.isBack('item-1');

    expect(host.runOnHost.mock.calls.map((call) => call.slice(1))).toEqual([
      ['true', 60_000, 30_000, undefined, {}],
      ['true', 5, 30_000, 'x', { sensitive: true }],
    ]);
    expect(host.serverIsBack).toHaveBeenCalledWith('item-1');
  });
});
