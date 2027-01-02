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

describe('NetworkManagerIpsSetupService', () => {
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

  describe('turning off and changes', () => {
    const running = { response: expect.objectContaining({ code: 'NETWORK_CHANGE_RUNNING' }) };
    const deactivate = (harness: ReturnType<typeof createNetworkHarness>) =>
      harness.ipsSetup.teardown({
        subscriptionId: 'sub-1',
        itemId: 'item-1',
        reason: 'deactivation',
        configDefaults: { NETWORK_UNINSTALL_ON_DEACTIVATION: 'true' },
      });

    it.each(['pending', 'rollback_pending'])('waits for a change that is %s', async (status) => {
      const harness = await enabled();

      harness.changesRepository.listRecentByItemId.mockResolvedValueOnce([{ status, createdAt: new Date() }]);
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
      await harness.ipsCollect.collectItem(harness.items[0] as never, network);
      expect(harness.applied).toEqual([]);
      expect(harness.notices).toEqual([]);
    });

    it('the end of the add-on waits for a running change and is finished by the job', async () => {
      const harness = await enabled();

      harness.host.tryBeginChange.mockReturnValueOnce(false);
      await deactivate(harness);
      expect(row(harness)['status']).toBe('active');
      await harness.ipsSetup.resumeRemovals();
      await settle();
      expect(row(harness)).toEqual(expect.objectContaining({ status: 'off', removalRequestedAt: null }));
      expect(harness.scripts).toHaveLength(1);
      await harness.ipsSetup.resumeRemovals();
      await settle();
      expect(harness.scripts).toHaveLength(1);
    });

    it('a waiting removal is dropped when the add-on is activated again', async () => {
      const harness = await enabled();

      harness.host.tryBeginChange.mockReturnValueOnce(false);
      await deactivate(harness);
      await harness.ipsSetup.cancelRemoval('item-1');
      await harness.ipsSetup.resumeRemovals();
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

  it('stays on the server on deactivation unless the tooling is removed', async () => {
    const harness = await enabled();

    await harness.ipsSetup.teardown({
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      reason: 'deactivation',
      configDefaults: {},
    });
    expect(row(harness)['status']).toBe('active');

    await harness.ipsSetup.teardown({
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      reason: 'deactivation',
      configDefaults: { NETWORK_UNINSTALL_ON_DEACTIVATION: 'true' },
    });
    await settle();
    expect(row(harness)['status']).toBe('off');

    await harness.ipsSetup.teardown({ subscriptionId: 'sub-1', reason: 'subscription-teardown' });
    expect(harness.store.ips).toEqual([]);
  });
});
