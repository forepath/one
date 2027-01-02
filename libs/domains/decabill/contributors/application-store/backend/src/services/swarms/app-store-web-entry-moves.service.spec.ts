import { refused, type ShopSwarm, shopSwarm, tenant } from '../../testing/shop-swarm.testing';
import { customer, SWARM } from '../../testing/store-servers.testing';

describe('AppStoreWebEntryMovesService', () => {
  let { world, entry, other, t, install, choose, row } = {} as ShopSwarm;

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick'] });
    ({ world, entry, other, t, install, choose, row } = shopSwarm());
  });

  afterEach(() => jest.useRealTimers());

  const saved = () => world.entryRows.get(SWARM);

  it('chooses a server of the swarm that has the store', async () => {
    await choose(entry);
    expect(saved()).toMatchObject({
      servers: [{ itemId: entry.item.id, subscriptionId: entry.item.subscriptionId }],
      gatewayKey: expect.stringMatching(/^[0-9a-f]{64}$/),
    });

    await expect(choose(other)).rejects.toMatchObject(
      refused('APP_STORE_SWARM_ENTRY_INVALID', { problem: 'store_missing' }),
    );
    await expect(
      tenant(() =>
        t.service.setWebEntry(SWARM, { mode: 'single', servers: ['00000000-0000-4000-8000-0000000000ff'] }, customer),
      ),
    ).rejects.toMatchObject(refused('APP_STORE_SWARM_ENTRY_INVALID', { problem: 'left_swarm' }));
  });

  it('changes nothing when the server stays', async () => {
    await choose(entry);

    const before = saved()?.generation;

    await choose(entry);
    expect(saved()?.generation).toBe(before);
  });

  it('keeps the server while web addresses need one', async () => {
    await choose(entry);
    await install({ http: { web: { enabled: true, kind: 'custom', fqdn: 'shop.example.com' } } });
    world.operationRows.clear();

    await expect(choose(null)).rejects.toMatchObject(
      refused('APP_STORE_SWARM_ENTRY_NAMES', {
        hostnames: [expect.objectContaining({ fqdn: 'shop.example.com', reasonCode: 'needs_entry' })],
      }),
    );
  });

  it('moves the addresses, prepares what waits again and remembers the former server', async () => {
    other.modules.push('application-store');
    await choose(entry);
    await install({ http: { web: { enabled: true, kind: 'custom', fqdn: 'shop.example.com' } } });

    const [waiting] = [...world.operationRows.values()];

    Object.assign(waiting ?? {}, { status: 'waiting' });
    await choose(other);

    expect(saved()).toMatchObject({ servers: [{ itemId: other.item.id }], follow: [row()?.id] });
    expect([...world.operationRows.values()].map(({ status }) => status)).toEqual(['failed', 'queued']);
    expect([...world.cleanupRows.values()]).toEqual([
      expect.objectContaining({ kind: 'gateway', itemId: entry.item.id, installationId: row()?.id }),
    ]);
  });
});
