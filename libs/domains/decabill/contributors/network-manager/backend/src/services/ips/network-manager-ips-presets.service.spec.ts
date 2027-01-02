import { ConflictException } from '@nestjs/common';

import { createNetworkHarness, settle } from '../../testing/network-harness.testing';

const customer = { userId: 'user-1', actorUserId: 'user-1' };
const admin = { asAdmin: true, actorUserId: 'admin-1' };
const both = [
  { subscriptionId: 'sub-1', itemId: 'item-1' },
  { subscriptionId: 'sub-2', itemId: 'item-2' },
];

type Harness = ReturnType<typeof createNetworkHarness>;

const states = (harness: Harness) => harness.store.assignments.map((row) => row['state']);

describe('NetworkManagerIpsPresetsService', () => {
  const ips = { mode: 'block' as const, protections: [{ key: 'nginx-auth' as const, enabled: true }] };

  it('switches IDS / IPS on, reports missing servers, and is the only one per service', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'ips', name: 'Block', ips }, customer);
    const other = await harness.presets.create({ kind: 'ips', name: 'Other' }, customer);

    await harness.servicePresets.assignToService('sub-1', 'item-1', preset.id, customer);
    expect(harness.applied).toHaveLength(0);
    await harness.rollout.run(preset.id);

    expect(harness.store.ips[0]['status']).toBe('active');
    expect(harness.store.assignments[0]).toEqual(
      expect.objectContaining({ state: 'sync', issues: [{ ref: 'nginx-auth', code: 'service_missing' }] }),
    );
    await expect(harness.servicePresets.assignToService('sub-1', 'item-1', other.id, customer)).rejects.toThrow(
      'already',
    );

    expect((await harness.overview.getOverview('sub-1', 'item-1', customer)).ips).toEqual({
      status: 'active',
      mode: 'block',
    });

    const state = await harness.ips.getState('sub-1', 'item-1', customer);

    expect(state).toEqual(
      expect.objectContaining({ mode: 'block', preset: expect.objectContaining({ name: 'Block' }) }),
    );
    await expect(harness.ips.updateSettings('sub-1', 'item-1', { mode: 'detect' }, customer)).rejects.toThrow('preset');
    await expect(
      harness.ips.updateSettings('sub-1', 'item-1', { allowlist: ['192.0.2.0/24'] }, customer),
    ).resolves.toEqual(expect.objectContaining({ status: 'applied' }));
  });

  it('a failed installation stops the rollout', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'ips', name: 'Block', ips }, customer);

    await harness.presets.assign(preset.id, both, customer);
    harness.outcomes.push({ outcome: 'failed', error: 'not valid' });
    await harness.rollout.run(preset.id);
    expect(states(harness)).toEqual(['failed', 'pending']);
    expect((await harness.presets.get(preset.id, customer)).rolloutState).toBe('halted');
  });

  describe('while another process sets IDS / IPS up', () => {
    async function installing() {
      const harness = createNetworkHarness();
      const preset = await harness.presets.create({ kind: 'ips', name: 'Block', ips }, admin);

      await harness.ips.enable('sub-1', 'item-1', {}, customer);
      await settle();
      Object.assign(harness.store.ips[0], { status: 'installing', runId: 'other', heartbeatAt: new Date() });
      await harness.servicePresets.assignToService('sub-1', 'item-1', preset.id, customer);
      harness.scripts.length = 0;

      return { harness, preset };
    }

    it('waits without a failure, and takes a run over that lost its process', async () => {
      const { harness, preset } = await installing();

      for (let round = 0; round < 20; round += 1) await harness.rollout.run(preset.id);

      expect(harness.store.assignments[0]).toEqual(expect.objectContaining({ state: 'pending', rolloutHeld: false }));
      expect(harness.store.rollouts[0]['failedAt']).toBeUndefined();
      expect(harness.scripts).toEqual([]);

      harness.store.ips[0]['heartbeatAt'] = new Date(Date.now() - 6 * 60_000);
      await harness.rollout.run(preset.id);
      expect(states(harness)).toEqual(['sync']);
    });

    it('refuses detaching', async () => {
      const { harness } = await installing();

      await expect(
        harness.servicePresets.detach('sub-1', 'item-1', harness.store.assignments[0]['id'], customer),
      ).rejects.toMatchObject({ response: expect.objectContaining({ code: 'NETWORK_IPS_BUSY' }) });
      expect(harness.store.assignments).toHaveLength(1);
    });
  });

  it('installs nothing when the preset is removed just before', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'ips', name: 'Block', ips }, customer);
    const begin = harness.ipsRepository.beginRun.getMockImplementation() as typeof harness.ipsRepository.beginRun;

    await harness.servicePresets.assignToService('sub-1', 'item-1', preset.id, customer);
    harness.ipsRepository.beginRun.mockImplementationOnce(async (...args) => {
      harness.store.assignments.length = 0;

      return await begin(...args);
    });
    await harness.rollout.run(preset.id);
    expect(harness.scripts).toEqual([]);
    expect(harness.store.ips[0]).toEqual(expect.objectContaining({ status: 'off', runId: null }));
  });

  it('tries again when another change runs at the end of the installation', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'ips', name: 'Block', ips }, admin);
    const busy = new ConflictException({ message: 'in progress', code: 'NETWORK_CHANGE_RUNNING' });

    jest.useFakeTimers();
    await harness.servicePresets.assignToService('sub-1', 'item-1', preset.id, customer);

    const change = jest.spyOn(harness.changes, 'change').mockRejectedValue(busy);
    const run = harness.rollout.run(preset.id);

    await jest.advanceTimersByTimeAsync(3 * 60_000);
    await run;
    jest.useRealTimers();
    expect(harness.store.assignments[0]).toEqual(expect.objectContaining({ state: 'pending', busyRounds: 1 }));
    expect(harness.store.rollouts[0]['failedAt']).toBeUndefined();
    expect(harness.notices).toEqual([]);

    change.mockRestore();
    harness.store.assignments[0]['busyAt'] = new Date(Date.now() - 61_000);
    await harness.rollout.run(preset.id);
    expect(states(harness)).toEqual(['sync']);
  });

  it('gives an installation less time in the rollout of a provided preset', async () => {
    const timeout = async (actor: { userId?: string; asAdmin?: boolean }) => {
      const harness = createNetworkHarness();
      const preset = await harness.presets.create({ kind: 'ips', name: 'Block', ips }, actor);

      await harness.servicePresets.assignToService('sub-1', 'item-1', preset.id, customer);
      await harness.rollout.run(preset.id);
      expect(states(harness)).toEqual(['sync']);

      const options = harness.host.run.mock.calls.map((call) => (call as unknown[])[2] as { timeoutMs: number });

      return Math.max(...options.map(({ timeoutMs }) => timeoutMs));
    };

    await expect(timeout(admin)).resolves.toBe(15 * 60_000);
    await expect(timeout(customer)).resolves.toBe(40 * 60_000);
  });
});
