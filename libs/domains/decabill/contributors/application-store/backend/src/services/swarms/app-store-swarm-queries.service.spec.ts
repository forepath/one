import { type ShopSwarm, shopSwarm, tenant } from '../../testing/shop-swarm.testing';
import { customer, REPOSITORY, SWARM, USER } from '../../testing/store-servers.testing';

describe('AppStoreSwarmQueriesService', () => {
  let { entry, other, t, install, run, row, choose } = {} as ShopSwarm;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    ({ entry, other, t, install, run, row, choose } = shopSwarm());
  });

  afterEach(() => jest.useRealTimers());

  it('shows the applications of a swarm and the servers that can receive visitors', async () => {
    await install();

    await expect(tenant(() => t.service.overview(SWARM, customer))).resolves.toMatchObject({
      swarm: { id: SWARM, name: 'shop' },
      blocker: null,
      installations: [{ name: 'one', target: 'swarm' }],
      webEntry: { mode: 'single', servers: [], hostnames: [] },
      entryOptions: [
        { itemId: entry.item.id, problem: null },
        { itemId: other.item.id, problem: 'store_missing' },
      ],
    });
  });

  it('shows the entry server with the names that lead there', async () => {
    await choose(entry);
    await install({ http: { web: { enabled: true, kind: 'custom', fqdn: 'shop.example.com' } } });

    await expect(tenant(() => t.service.overview(SWARM, customer))).resolves.toMatchObject({
      webEntry: {
        servers: [{ itemId: entry.item.id, publicIpv4: entry.item.serverInfoSnapshot.publicIp }],
        hostnames: [{ installationName: 'one', endpoint: 'web', kind: 'custom', fqdn: 'shop.example.com' }],
      },
    });
  });

  it('lists the swarms of a customer, and whether a template fits', async () => {
    const template = { repositoryId: REPOSITORY, app: 'shop', version: '1.0.0' };

    await expect(tenant(() => t.service.targets(USER, template))).resolves.toEqual([
      expect.objectContaining({ swarmId: SWARM, available: true, compatible: true, webEntry: false }),
    ]);
  });

  it('reveals secrets only when that is asked for, and shows what was done', async () => {
    await install();
    await run();

    const id = row()?.id as string;
    const secret = row()?.values?.['SECRET'];

    expect((await tenant(() => t.service.get(SWARM, id, customer))).values['SECRET']).not.toBe(secret);
    expect((await tenant(() => t.service.get(SWARM, id, customer, { reveal: true }))).values['SECRET']).toBe(secret);
    await expect(tenant(() => t.service.operations(SWARM, id, customer))).resolves.toMatchObject([
      { kind: 'install', status: 'succeeded' },
    ]);
    await expect(tenant(() => t.service.get(SWARM, 'other', customer))).rejects.toThrow('not found');
  });
});
