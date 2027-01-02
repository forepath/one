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

describe('NetworkManagerIpsService', () => {
  it('is off until it is enabled and does not ask the server then', async () => {
    const harness = createNetworkHarness();
    const state = await harness.ips.getState('sub-1', 'item-1', customer);

    expect(state).toEqual(expect.objectContaining({ status: 'off', mode: 'detect', live: null, readOnly: false }));
    expect(harness.host.run).not.toHaveBeenCalled();
    expect(harness.store.ips).toEqual([]);
  });

  it('checks owner, suspension and the read-only setting', async () => {
    const harness = await enabled();

    await expect(harness.ips.getState('sub-1', 'item-1', { userId: 'user-2' })).rejects.toThrow('not found');
    await expect(harness.ips.block('sub-1', 'item-1', '192.0.2.1', { userId: 'user-2' })).rejects.toThrow('not found');

    harness.addonDefaults['NETWORK_CUSTOMER_ACCESS'] = 'read';
    await expect(harness.ips.disable('sub-1', 'item-1', customer)).rejects.toThrow('not available');
    await expect(harness.ips.getState('sub-1', 'item-1', customer)).resolves.toEqual(
      expect.objectContaining({ readOnly: true }),
    );
    await expect(harness.ips.block('sub-1', 'item-1', '192.0.2.1', { asAdmin: true })).resolves.toEqual({
      address: '192.0.2.1',
    });

    delete harness.addonDefaults['NETWORK_CUSTOMER_ACCESS'];
    harness.items[0]['suspendedAt'] = new Date();
    await expect(harness.ips.unblock('sub-1', 'item-1', '192.0.2.1', customer)).rejects.toThrow();
  });

  it('shows the blocked addresses live, with the foreign jails', async () => {
    const harness = await enabled();

    harness.hostState.ips.blocked =
      'jail decabill-sshd 9 1 4\n203.0.113.50  2026-12-31 11:25:21 + 3600 = 2026-12-31 12:25:21';

    const state = await harness.ips.getState('sub-1', 'item-1', customer);

    expect(state.live).toEqual(
      expect.objectContaining({
        running: true,
        foreignJails: ['sshd'],
        blockedCount: 1,
        blocked: [expect.objectContaining({ address: '203.0.113.50', protection: 'sshd' })],
      }),
    );
    expect(state.protections.find(({ key }) => key === 'nginx-auth')?.available).toBe(false);
    expect(state.builtinAllowlist).toContainEqual({ value: '198.51.100.7/32', reason: 'decabill' });
    expect(JSON.stringify(harness.store)).not.toContain('203.0.113.50');

    harness.host.run.mockRejectedValueOnce(new Error('unreachable'));
    await expect(harness.ips.getState('sub-1', 'item-1', customer)).resolves.toEqual(
      expect.objectContaining({ status: 'active', live: null }),
    );
  });

  it('blocks and unblocks other addresses without writing them to audit or webhook', async () => {
    const harness = await enabled();

    harness.auditLog.log.mockClear();
    harness.publisher.publish.mockClear();
    await harness.ips.block('sub-1', 'item-1', '192.0.2.99', customer);
    await harness.ips.unblock('sub-1', 'item-1', '192.0.2.99', customer);

    expect(harness.scripts[0]).toContain('set decabill-manual banip 192.0.2.99');
    expect(harness.scripts[1]).toContain('unbanip 192.0.2.99');
    expect(JSON.stringify(harness.auditLog.log.mock.calls)).not.toContain('192.0.2.99');
    expect(JSON.stringify(harness.publisher.publish.mock.calls)).not.toContain('192.0.2.99');
    await expect(harness.ips.block('sub-1', 'item-1', '192.0.2.1$(id)', customer)).rejects.toThrow('Invalid');
  });

  it('refuses changes while it is off', async () => {
    const harness = createNetworkHarness();

    await expect(harness.ips.updateSettings('sub-1', 'item-1', {}, customer)).rejects.toThrow('not enabled');
    await expect(harness.ips.block('sub-1', 'item-1', '192.0.2.1', customer)).rejects.toThrow('not enabled');
    await expect(harness.ips.disable('sub-1', 'item-1', customer)).rejects.toThrow('not enabled');
  });

  it('removes everything on disable', async () => {
    const harness = await enabled();

    await expect(harness.ips.disable('sub-1', 'item-1', customer)).resolves.toEqual({ started: true });
    await settle();
    expect(row(harness)['status']).toBe('off');
    expect(harness.scripts[0]).toContain('pkg_remove');
  });
});
