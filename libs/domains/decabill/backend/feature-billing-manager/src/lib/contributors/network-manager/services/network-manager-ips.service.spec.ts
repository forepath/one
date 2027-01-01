import { createNetworkHarness, settle } from '../utils/__fixtures__/network-harness.fixtures';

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

  it('installs in the background and applies the configuration with a rollback', async () => {
    const harness = createNetworkHarness();

    await expect(harness.ips.enable('sub-1', 'item-1', { mode: 'block' }, customer)).resolves.toEqual({
      started: true,
    });
    expect(row(harness)['status']).toBe('installing');
    await expect(harness.ips.enable('sub-1', 'item-1', {}, customer)).rejects.toThrow('being set up');
    await settle();

    expect(row(harness)['status']).toBe('active');
    expect(harness.scripts[0]).toContain('fail2ban');
    expect(harness.applied).toHaveLength(1);
    expect(harness.applied[0].rollback).toContain('decabill-ips-apply');

    const jail = harness.applied[0].files.find((file) => file.path.endsWith('decabill.local'))?.content;

    // Decabill's own address, read from the running connection.
    expect(jail).toContain('198.51.100.7/32');
    await expect(harness.ips.enable('sub-1', 'item-1', {}, customer)).rejects.toThrow('already on');
  });

  it.each(['failed', 'rollback_pending'])('ends as failed when the change is %s, with a notice', async (outcome) => {
    const harness = createNetworkHarness();

    harness.outcomes.push({ outcome });
    await harness.ips.enable('sub-1', 'item-1', {}, customer);
    await settle();

    expect(row(harness)).toEqual(expect.objectContaining({ status: 'failed', error: expect.any(String) }));
    expect(harness.notices).toContainEqual(
      expect.objectContaining({ code: 'network_manager.ips_setup_failed', itemId: 'item-1' }),
    );
    // Another try is possible.
    await harness.ips.enable('sub-1', 'item-1', {}, customer);
    await settle();
    expect(row(harness)['status']).toBe('active');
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

  it.each([
    ['198.51.100.7', 'Decabill'],
    ['203.0.113.10', 'the server'],
    ['127.0.0.1', 'loopback'],
    ['192.0.2.5', 'the allowlist'],
  ])('never blocks %s (%s)', async (address) => {
    const harness = await enabled();

    if (address === '192.0.2.5')
      await harness.ips.updateSettings('sub-1', 'item-1', { allowlist: ['192.0.2.0/24'] }, customer);

    // The own address of the fixture server.
    const own = (await harness.host.detect()).interfaces.find((iface) => !iface.loopback)?.addresses[0].address ?? '';

    await expect(
      harness.ips.block('sub-1', 'item-1', address === '203.0.113.10' ? own : address, customer),
    ).rejects.toThrow('cannot be blocked');
    expect(harness.scripts).toHaveLength(0);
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

  it('collects counts, never addresses, and needs two comparable collections for new blocks', async () => {
    const harness = await enabled();
    const item = harness.items[0] as never;
    const collect = async (blocked: string) => {
      harness.hostState.ips.blocked = blocked;
      harness.store.samples.length = 0;
      await harness.ips.collectItem(item, await harness.host.detect());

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
    await harness.ips.collectItem(item, await harness.host.detect());
    expect(harness.applied).toHaveLength(1);
    expect(harness.store.changes.at(-1)).toEqual(expect.objectContaining({ kind: 'ips.repair' }));
    expect(harness.notices.at(-1)).toEqual(expect.objectContaining({ resolved: 'network_manager.ips_inactive' }));

    harness.hostState.ips.active = false;
    harness.outcomes.push({ outcome: 'failed' });
    await harness.ips.collectItem(item, await harness.host.detect());
    expect(harness.notices.at(-1)).toEqual(
      expect.objectContaining({ code: 'network_manager.ips_inactive', severity: 'danger' }),
    );

    // Not again at the next collection.
    await harness.ips.collectItem(item, await harness.host.detect());
    expect(harness.applied).toHaveLength(2);
  });

  describe('turning off and changes', () => {
    const running = { response: expect.objectContaining({ code: 'NETWORK_CHANGE_RUNNING' }) };
    const deactivate = (harness: ReturnType<typeof createNetworkHarness>) =>
      harness.ips.teardown({
        subscriptionId: 'sub-1',
        itemId: 'item-1',
        reason: 'deactivation',
        configDefaults: { NETWORK_UNINSTALL_ON_DEACTIVATION: 'true' },
      });

    it.each(['pending', 'rollback_pending'])('waits for a change that is %s', async (status) => {
      const harness = await enabled();

      harness.changes.findRecentByItemId.mockResolvedValueOnce([{ status, createdAt: new Date() }]);
      await expect(harness.ips.disable('sub-1', 'item-1', customer)).rejects.toMatchObject(running);
      expect(row(harness)['status']).toBe('active');
      expect(harness.scripts).toEqual([]);
    });

    it('a change or repair that was waiting does not bring the files back', async () => {
      const harness = await enabled();
      const detect = harness.host.detect.getMockImplementation() as typeof harness.host.detect;
      const turnedOff = async () => {
        Object.assign(row(harness), { status: 'removing', runId: 'removal' });

        return await detect();
      };

      harness.host.detect.mockImplementationOnce(turnedOff);
      await expect(
        harness.ips.updateSettings('sub-1', 'item-1', { allowlist: ['192.0.2.0/24'] }, customer),
      ).rejects.toMatchObject({ response: expect.objectContaining({ code: 'NETWORK_IPS_BUSY' }) });

      Object.assign(row(harness), { status: 'active', runId: null });
      harness.hostState.ips.active = false;

      const network = await detect();

      harness.notices.length = 0;
      harness.host.detect.mockImplementationOnce(turnedOff);
      await harness.ips.collectItem(harness.items[0] as never, network);
      expect(harness.applied).toEqual([]);
      expect(harness.notices).toEqual([]);
    });

    it('the end of the add-on waits for a running change and is finished by the job', async () => {
      const harness = await enabled();

      harness.host.tryBeginChange.mockReturnValueOnce(false);
      await deactivate(harness);
      expect(row(harness)['status']).toBe('active');
      await harness.ips.resumeRemovals();
      await settle();
      expect(row(harness)).toEqual(expect.objectContaining({ status: 'off', removalRequestedAt: null }));
      expect(harness.scripts).toHaveLength(1);
      await harness.ips.resumeRemovals();
      await settle();
      expect(harness.scripts).toHaveLength(1);
    });

    it('a waiting removal is dropped when the add-on is activated again', async () => {
      const harness = await enabled();

      harness.host.tryBeginChange.mockReturnValueOnce(false);
      await deactivate(harness);
      await harness.ips.cancelRemoval('item-1');
      await harness.ips.resumeRemovals();
      await settle();
      expect(row(harness)).toEqual(expect.objectContaining({ status: 'active', removalRequestedAt: null }));
      expect(harness.scripts).toHaveLength(0);
    });

    it('the end of the add-on completes when the server cannot be reached', async () => {
      const harness = await enabled();

      harness.host.run.mockRejectedValue(new Error('unreachable'));
      await deactivate(harness);
      await settle();
      expect(row(harness)).toEqual(expect.objectContaining({ status: 'failed', removalRequestedAt: null }));
    });
  });

  describe('an installation that takes long', () => {
    afterEach(() => jest.useRealTimers());

    async function hanging() {
      const harness = createNetworkHarness();
      const run = harness.host.run.getMockImplementation() as NonNullable<
        ReturnType<typeof harness.host.run.getMockImplementation>
      >;
      let finish = () => undefined as void;

      harness.host.run.mockImplementationOnce(async (...args) => {
        await new Promise<void>((resolve) => (finish = resolve));

        return await run(...args);
      });
      await harness.ips.enable('sub-1', 'item-1', {}, customer);

      return { harness, finish: () => finish() };
    }

    it('is never started twice while its process is alive', async () => {
      jest.useFakeTimers();

      const { harness } = await hanging();

      await jest.advanceTimersByTimeAsync(30 * 60_000);
      expect(Date.now() - row(harness)['heartbeatAt'].getTime()).toBeLessThanOrEqual(60_000);
      await expect(harness.ips.enable('sub-1', 'item-1', {}, customer)).rejects.toThrow('being set up');
      expect(row(harness)['status']).toBe('installing');
    });

    it('is taken over some minutes after its process stopped; the old process changes nothing any more', async () => {
      const { harness, finish } = await hanging();

      row(harness)['heartbeatAt'] = new Date(Date.now() - 4 * 60_000);
      await expect(harness.ips.enable('sub-1', 'item-1', {}, customer)).rejects.toThrow('being set up');
      row(harness)['heartbeatAt'] = new Date(Date.now() - 6 * 60_000);
      await expect(harness.ips.getState('sub-1', 'item-1', customer)).resolves.toEqual(
        expect.objectContaining({ status: 'failed' }),
      );
      await harness.ips.enable('sub-1', 'item-1', {}, customer);
      await settle();
      expect(row(harness)['status']).toBe('active');
      expect(harness.applied).toHaveLength(1);
      harness.notices.length = 0;
      finish();
      await settle();
      expect(row(harness)['status']).toBe('active');
      expect(harness.applied).toHaveLength(1);
      expect(harness.notices).toEqual([]);
    });
  });

  it('delivers charts only while it is on', async () => {
    const query = { from: new Date(0), to: new Date() } as never;
    const off = createNetworkHarness();

    await expect(off.ips.getMetrics('sub-1', 'item-1', query)).resolves.toEqual([]);

    const harness = await enabled();

    await expect(harness.ips.getMetrics('sub-1', 'item-1', query)).resolves.toEqual([
      expect.objectContaining({ key: 'network_ips_blocked' }),
      expect.objectContaining({ key: 'network_ips_events' }),
    ]);
    await expect(harness.ips.getMetrics('sub-9', 'item-1', query)).resolves.toEqual([]);
  });

  it('stays on the server on deactivation unless the tooling is removed', async () => {
    const harness = await enabled();

    await harness.ips.teardown({
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      reason: 'deactivation',
      configDefaults: {},
    });
    expect(row(harness)['status']).toBe('active');

    await harness.ips.teardown({
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      reason: 'deactivation',
      configDefaults: { NETWORK_UNINSTALL_ON_DEACTIVATION: 'true' },
    });
    await settle();
    expect(row(harness)['status']).toBe('off');

    await harness.ips.teardown({ subscriptionId: 'sub-1', reason: 'subscription-teardown' });
    expect(harness.store.ips).toEqual([]);
  });
});
