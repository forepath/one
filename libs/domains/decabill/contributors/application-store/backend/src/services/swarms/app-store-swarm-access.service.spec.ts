import { AppStoreSwarmAccessService } from './app-store-swarm-access.service';

describe('AppStoreSwarmAccessService', () => {
  const item = (id: string, more: object = {}) => ({
    id,
    subscriptionId: `sub-${id}`,
    provisioningStatus: 'active',
    providerReference: id,
    suspendedAt: null,
    subscription: { status: 'active' },
    ...more,
  });
  const node = (itemId: string, more: object = {}) => ({
    itemId,
    subscriptionId: `sub-${itemId}`,
    availability: 'active',
    state: 'ready',
    ...more,
  });
  const setup = (modules: Record<string, string[]>, nodes = [node('a'), node('b')], items = [item('a'), item('b')]) => {
    const swarm = { id: 'swarm', state: 'active', sharedNetwork: 'shared', nodes };
    const store = {
      activeModules: jest.fn(async (id: string) => new Set(modules[id] ?? [])),
      publicIpv4: () => '203.0.113.5',
      assertService: jest.fn(async () => ({ item: { id: 'a' } })),
    };
    const entry = { swarmId: 'swarm', servers: [{ itemId: 'a', subscriptionId: 'sub-a' }] };
    const access = new AppStoreSwarmAccessService(
      {
        swarms: {
          getSwarm: async () => swarm,
          listByIds: async (ids: string[]) => (ids.includes('swarm') ? [swarm] : []),
          listByUser: async () => [swarm],
        },
      } as never,
      store as never,
      { findByIdsWithSubscription: async (ids: string[]) => items.filter(({ id }) => ids.includes(id)) } as never,
      { listBySwarm: async () => [] } as never,
      { listBySwarmIds: async () => [entry] } as never,
    );

    return { access, store };
  };
  const everywhere = { 'sub-a': ['application-store', 'dns-manager', 'network-manager'], 'sub-b': ['network-manager'] };

  it('needs the store on one server to change something', async () => {
    const { access } = setup(everywhere);
    const open = await access.context('swarm', { userId: 'user' });
    const closed = await setup({}).access.context('swarm', { userId: 'user' });

    expect(() => access.assertChangeable(open)).not.toThrow();
    expect(closed.blocker).toBe('store_missing');
    expect(() => access.assertChangeable(closed)).toThrow('No server of the swarm has the Application Store');
  });

  it('counts DNS on the entry server and other add-ons everywhere', async () => {
    const { access } = setup(everywhere);
    const context = await access.context('swarm', { userId: 'user' });

    expect(access.modules(context)).toEqual({ dnsManager: true, networkManager: true, interconnect: false });
    await expect(access.scope(context)).resolves.toMatchObject({ swarmId: 'swarm', sharedNetwork: 'shared' });
  });

  it('knows swarms in the background, and that one is gone', async () => {
    const { access } = setup(everywhere);

    await expect(access.find('swarm')).resolves.toMatchObject({ asAdmin: true });
    await expect(access.find('other')).resolves.toBeNull();
    await expect(access.listByUser('user')).resolves.toHaveLength(1);
    await expect(access.isGone({ itemId: 'a', subscriptionId: 'sub-a' })).resolves.toBe(false);
    await expect(access.isGone({ itemId: 'x', subscriptionId: 'sub-x' })).resolves.toBe(true);
  });

  it.each([
    ['left_swarm', [node('b')], undefined],
    ['drained', [node('a', { availability: 'drain' })], undefined],
    ['unreachable', [node('a', { state: 'unreachable' })], undefined],
    ['suspended', [node('a')], [item('a', { suspendedAt: new Date() })]],
    ['server_gone', [node('a')], []],
    [null, [node('a')], undefined],
  ])('says that the entry server has the problem %s', async (problem, nodes, items) => {
    const { access } = setup(everywhere, nodes, items as never);
    const context = await access.context('swarm', { asAdmin: true });

    expect(access.entryProblem(context, { itemId: 'a', subscriptionId: 'sub-a' })).toBe(problem);
  });

  it('opens the entry server as a service of the store', async () => {
    const { access, store } = setup(everywhere);
    const context = await access.context('swarm', { userId: 'user' });

    await expect(access.entryService(context)).resolves.toEqual({ item: { id: 'a' } });
    expect(store.assertService).toHaveBeenCalledWith('sub-a', 'a', { asAdmin: true });
    await expect(access.entryService(context, null)).resolves.toBeNull();
    await expect(access.entryService(context, { itemId: 'b', subscriptionId: 'sub-b' })).resolves.toBeNull();
  });
});
