import { createNetworkHarness, settle } from '../../testing/network-harness.testing';

const customer = { userId: 'user-1', actorUserId: 'user-1' };
const row = (harness: ReturnType<typeof createNetworkHarness>) => harness.store.ips[0];

async function enabled(mode: 'detect' | 'block' = 'block') {
  const harness = createNetworkHarness();

  await harness.ips.enable('sub-1', 'item-1', { mode }, customer);
  await settle();
  harness.applied.length = 0;
  harness.scripts.length = 0;

  return harness;
}

describe('NetworkManagerIpsConfigService', () => {
  it('saves settings only after the server took them', async () => {
    const harness = await enabled();

    harness.outcomes.push({ outcome: 'rollback_pending' });
    await expect(harness.ips.updateSettings('sub-1', 'item-1', { mode: 'detect' }, customer)).resolves.toEqual(
      expect.objectContaining({ status: 'rollback_pending' }),
    );
    expect(row(harness)['config'].mode).toBe('block');

    await harness.ips.updateSettings('sub-1', 'item-1', { mode: 'detect', allowlist: ['192.0.2.0/24'] }, customer);
    expect(row(harness)['config']).toEqual(expect.objectContaining({ mode: 'detect', allowlist: ['192.0.2.0/24'] }));
    expect(harness.applied.at(-1)?.files.find((file) => file.path.endsWith('table.nft'))?.content).toContain(
      '192.0.2.0/24',
    );

    // A protection without its server changes nothing on the host, but is kept for later.
    harness.applied.length = 0;
    await harness.ips.updateSettings(
      'sub-1',
      'item-1',
      { protections: [{ key: 'nginx-auth', enabled: true }] },
      customer,
    );
    expect(harness.applied).toHaveLength(0);
    expect(row(harness)['config'].protections).toContainEqual(
      expect.objectContaining({ key: 'nginx-auth', enabled: true }),
    );
  });
});
