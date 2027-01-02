import { createNetworkHarness, settle } from '../../testing/network-harness.testing';

const customer = { userId: 'user-1', actorUserId: 'user-1' };

async function enabled(mode: 'detect' | 'block' = 'block') {
  const harness = createNetworkHarness();

  await harness.ips.enable('sub-1', 'item-1', { mode }, customer);
  await settle();
  harness.applied.length = 0;
  harness.scripts.length = 0;

  return harness;
}

describe('NetworkManagerIpsCollectService', () => {
  it('collects counts, never addresses, and needs two comparable collections for new blocks', async () => {
    const harness = await enabled();
    const item = harness.items[0] as never;
    const collect = async (blocked: string) => {
      harness.hostState.ips.blocked = blocked;
      harness.store.samples.length = 0;
      await harness.ipsCollect.collectItem(item, await harness.host.detect());

      return Object.fromEntries(harness.store.samples.map((sample) => [sample['seriesKey'], sample['value']]));
    };

    await expect(collect('jail decabill-sshd 100 5 40')).resolves.toEqual({ current: 5, attempts: 0, blocks: 0 });
    await expect(collect('jail decabill-sshd 130 7 45')).resolves.toEqual({ current: 7, attempts: 30, blocks: 5 });
    // Fail2Ban restarted: restored blocks are not new ones.
    harness.hostState.ips.epoch = '2';
    await expect(collect('jail decabill-sshd 200 7 90')).resolves.toEqual({ current: 7, attempts: 0, blocks: 0 });
    expect(harness.applied).toHaveLength(0);
  });

  it('repairs a removed table, and reports when that fails', async () => {
    const harness = await enabled();
    const item = harness.items[0] as never;

    harness.hostState.ips.active = false;
    await harness.ipsCollect.collectItem(item, await harness.host.detect());
    expect(harness.applied).toHaveLength(1);
    expect(harness.store.changes.at(-1)).toEqual(expect.objectContaining({ kind: 'ips.repair' }));
    expect(harness.notices.at(-1)).toEqual(expect.objectContaining({ resolved: 'network_manager.ips_inactive' }));

    harness.hostState.ips.active = false;
    harness.outcomes.push({ outcome: 'failed' });
    await harness.ipsCollect.collectItem(item, await harness.host.detect());
    expect(harness.notices.at(-1)).toEqual(
      expect.objectContaining({ code: 'network_manager.ips_inactive', severity: 'danger' }),
    );

    // Not again at the next collection.
    await harness.ipsCollect.collectItem(item, await harness.host.detect());
    expect(harness.applied).toHaveLength(2);
  });

  it('delivers charts only while it is on', async () => {
    const query = { from: new Date(0), to: new Date() } as never;
    const off = createNetworkHarness();

    await expect(off.ipsCollect.getMetrics('sub-1', 'item-1', query)).resolves.toEqual([]);

    const harness = await enabled();

    await expect(harness.ipsCollect.getMetrics('sub-1', 'item-1', query)).resolves.toEqual([
      expect.objectContaining({ key: 'network_ips_blocked' }),
      expect.objectContaining({ key: 'network_ips_events' }),
    ]);
    await expect(harness.ipsCollect.getMetrics('sub-9', 'item-1', query)).resolves.toEqual([]);
  });
});
