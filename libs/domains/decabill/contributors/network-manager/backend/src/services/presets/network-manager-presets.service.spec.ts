import { createNetworkHarness } from '../../testing/network-harness.testing';

const customer = { userId: 'user-1', actorUserId: 'user-1' };
const stranger = { userId: 'user-2', actorUserId: 'user-2' };
const admin = { asAdmin: true, actorUserId: 'admin-1' };
const https = { action: 'allow' as const, protocol: 'tcp' as const, port: '443' };
const smtp = { action: 'allow' as const, protocol: 'tcp' as const, port: '25' };
const both = [
  { subscriptionId: 'sub-1', itemId: 'item-1' },
  { subscriptionId: 'sub-2', itemId: 'item-2' },
];

type Harness = ReturnType<typeof createNetworkHarness>;

const ports = (harness: Harness, itemId: string) =>
  harness.store.rules.filter((row) => row['itemId'] === itemId).map((row) => row['spec'].portFrom);
const states = (harness: Harness) => harness.store.assignments.map((row) => row['state']);

async function rolledOut(actor: { userId?: string; asAdmin?: boolean } = customer) {
  const harness = createNetworkHarness();
  const preset = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https, smtp] }, actor);

  await harness.presets.assign(preset.id, both, customer);
  await harness.rollout.run(preset.id);
  harness.applied.length = 0;

  return { harness, preset };
}

describe('NetworkManagerPresetsService', () => {
  const foreign = { subscriptionId: 'sub-3', itemId: 'item-3' };

  async function halted() {
    const { harness, preset } = await rolledOut(admin);

    await harness.presets.assign(preset.id, [foreign], stranger);
    await harness.rollout.run(preset.id);
    await harness.presets.update(preset.id, { version: 1, rules: [https] }, admin);
    harness.applied.length = 0;
    harness.outcomes.push({ outcome: 'failed', error: 'ufw refused' });
    await harness.rollout.run(preset.id);

    return { harness, preset };
  }

  const cooledDown = (harness: Harness) =>
    harness.store.rollouts.forEach((row) => (row['failedAt'] = new Date(Date.now() - 16 * 60_000)));

  it('prepares presets without a service, only for customers who can get the add-on', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'firewall', name: ' Web  server ', rules: [https] }, customer);

    expect(preset).toEqual(
      expect.objectContaining({ name: 'Web server', provided: false, readOnly: false, version: 1, assignments: [] }),
    );
    expect(preset.rules).toEqual([expect.objectContaining({ port: '443', enabled: true })]);

    harness.offering.assertAvailable.mockRejectedValueOnce(new Error('not offered'));
    await expect(harness.presets.create({ kind: 'ips', name: 'X' }, customer)).rejects.toThrow('not offered');
  });

  it('shows customers only their own services of a provided preset', async () => {
    const { harness, preset } = await rolledOut(admin);

    await harness.presets.assign(preset.id, [{ subscriptionId: 'sub-3', itemId: 'item-3' }], stranger);
    expect((await harness.presets.get(preset.id, stranger)).assignments.map(({ itemId }) => itemId)).toEqual([
      'item-3',
    ]);
    expect((await harness.presets.get(preset.id, customer)).assignmentCounts.sync).toBe(2);
    expect((await harness.presets.get(preset.id, admin)).assignments).toHaveLength(3);
  });

  it('never assigns to services of others, and changes nothing when one is not allowed', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https] }, customer);
    const foreign = { subscriptionId: 'sub-3', itemId: 'item-3' };

    await expect(harness.presets.assign(preset.id, [both[0], foreign], customer)).rejects.toThrow('not found');
    await expect(harness.presets.assign(preset.id, [both[0], foreign], admin)).rejects.toThrow('another customer');
    await expect(harness.servicePresets.assignToService('sub-3', 'item-3', preset.id, admin)).rejects.toThrow(
      'another customer',
    );
    expect(harness.store.assignments).toEqual([]);
  });

  it('rolls out one server after another in the background', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https, smtp] }, customer);

    await expect(harness.presets.assign(preset.id, both, customer)).resolves.toEqual({ assigned: 2, skipped: 0 });
    expect(harness.applied).toHaveLength(0);
    expect(harness.trigger).toHaveBeenCalledWith(preset.id);
    await harness.rollout.run(preset.id);

    expect(harness.applied.map(({ itemId }) => itemId)).toEqual(['item-1', 'item-2']);
    expect(ports(harness, 'item-1')).toEqual([443, 25]);
    expect(states(harness)).toEqual(['sync', 'sync']);
    expect(harness.store.presets[0]['rolloutState']).toBe('idle');
    await expect(harness.presets.assign(preset.id, both, customer)).resolves.toEqual({ assigned: 0, skipped: 2 });
  });

  it('a new name or an unchanged content rolls out nothing', async () => {
    const { harness, preset } = await rolledOut();
    const rules = (preset.rules ?? []).map((rule, index) => ({ ...[https, smtp][index], id: rule.id }));

    harness.trigger.mockClear();

    const renamed = await harness.presets.update(preset.id, { version: 1, name: 'Shop', rules }, customer);

    expect(renamed).toEqual(expect.objectContaining({ name: 'Shop', version: 1 }));
    expect(harness.trigger).not.toHaveBeenCalled();
    expect(states(harness)).toEqual(['sync', 'sync']);
  });

  it('refuses a change based on an old version', async () => {
    const { harness, preset } = await rolledOut();

    await harness.presets.update(preset.id, { version: 1, rules: [https] }, customer);
    await expect(harness.presets.update(preset.id, { version: 1, rules: [smtp] }, customer)).rejects.toThrow(
      'meanwhile',
    );
  });

  it('stops at the first failure and goes on when it is resumed', async () => {
    const { harness, preset } = await rolledOut();

    await harness.presets.update(preset.id, { version: 1, rules: [https] }, customer);
    harness.outcomes.push({ outcome: 'failed', error: 'ufw refused' });
    await harness.rollout.run(preset.id);

    expect(harness.applied.map(({ itemId }) => itemId)).toEqual(['item-1']);
    expect(states(harness)).toEqual(['failed', 'pending']);
    expect(harness.store.assignments[0]['error']).toBe('ufw refused');
    expect((await harness.presets.get(preset.id, customer)).rolloutState).toBe('halted');
    expect(harness.notices).toContainEqual(
      expect.objectContaining({ code: 'network_manager.preset_failed', itemId: 'item-1' }),
    );
    // The job leaves it alone.
    await harness.rollout.resumeTenant();
    await harness.rollout.run(preset.id);
    expect(harness.applied).toHaveLength(1);

    await harness.presets.resumeRollout(preset.id, customer);
    await harness.rollout.run(preset.id);
    expect(states(harness)).toEqual(['sync', 'sync']);
    expect(harness.notices).toContainEqual(expect.objectContaining({ resolved: 'network_manager.preset_failed' }));
  });

  it('stops for this customer only', async () => {
    const { harness, preset } = await halted();

    expect(harness.applied.map(({ itemId }) => itemId)).toEqual(['item-1', 'item-3']);
    expect(states(harness)).toEqual(['failed', 'pending', 'sync']);
    expect(harness.store.presets[0]['rolloutState']).toBe('idle');
    await harness.rollout.resumeTenant();
    expect(harness.applied).toHaveLength(2);
    expect((await harness.presets.get(preset.id, customer)).rolloutState).toBe('halted');
    expect((await harness.presets.get(preset.id, admin)).rolloutState).toBe('halted');
  });

  it('is not visible to other customers, who cannot resume it either', async () => {
    const { harness, preset } = await halted();
    const seen = {
      rolloutState: 'idle',
      assignmentCounts: { pending: 0, sync: 1, update_available: 0, failed: 0 },
    };

    expect(await harness.presets.get(preset.id, stranger)).toEqual(expect.objectContaining(seen));
    expect(await harness.presets.list('firewall', stranger)).toEqual([expect.objectContaining(seen)]);
    harness.trigger.mockClear();
    await harness.presets.resumeRollout(preset.id, stranger);
    expect(harness.trigger).not.toHaveBeenCalled();
    expect(states(harness)).toEqual(['failed', 'pending', 'sync']);

    // Nor does a customer see that the rollout runs for someone else.
    cooledDown(harness);
    await harness.presets.resumeRollout(preset.id, customer);
    expect(harness.store.presets[0]['rolloutState']).toBe('running');
    expect((await harness.presets.get(preset.id, stranger)).rolloutState).toBe('idle');
  });

  it('customers resume their own part, admins every part', async () => {
    const { harness, preset } = await halted();

    Object.assign(harness.store.assignments[2], { state: 'failed' });
    cooledDown(harness);
    await harness.presets.resumeRollout(preset.id, customer);
    await harness.rollout.run(preset.id);
    expect(states(harness)).toEqual(['sync', 'sync', 'failed']);

    Object.assign(harness.store.assignments[0], { state: 'failed' });
    await harness.presets.resumeRollout(preset.id, admin);
    await harness.rollout.run(preset.id);
    expect(states(harness)).toEqual(['sync', 'sync', 'sync']);
  });

  it('needs write access to the service', async () => {
    const { harness, preset } = await halted();

    harness.addonDefaults['NETWORK_CUSTOMER_ACCESS'] = 'read';
    await expect(harness.presets.resumeRollout(preset.id, customer)).rejects.toThrow('not available');
    expect(states(harness)).toEqual(['failed', 'pending', 'sync']);
  });

  it('stays stopped when the failed service is detached, until it is resumed', async () => {
    const { harness, preset } = await halted();

    await harness.servicePresets.detach('sub-1', 'item-1', harness.store.assignments[0]['id'], customer);
    await harness.rollout.run(preset.id);
    expect(states(harness)).toEqual(['pending', 'sync']);
    expect((await harness.presets.get(preset.id, customer)).rolloutState).toBe('halted');
    cooledDown(harness);
    await harness.presets.resumeRollout(preset.id, customer);
    await harness.rollout.run(preset.id);
    expect(states(harness)).toEqual(['sync', 'sync']);
  });

  it('leaves suspended services pending and goes on with the next one', async () => {
    const { harness, preset } = await rolledOut();

    harness.items[0]['suspendedAt'] = new Date();
    await harness.presets.update(preset.id, { version: 1, rules: [https] }, customer);
    await harness.rollout.run(preset.id);
    expect(states(harness)).toEqual(['pending', 'sync']);
    expect(harness.store.presets[0]['rolloutState']).toBe('running');

    harness.items[0]['suspendedAt'] = null;
    await harness.rollout.run(preset.id);
    expect(states(harness)).toEqual(['sync', 'sync']);
    expect(harness.store.presets[0]['rolloutState']).toBe('idle');
  });

  it('customers cannot change a read-only service through their preset', async () => {
    const { harness, preset } = await rolledOut();

    harness.addonDefaults['NETWORK_CUSTOMER_ACCESS'] = 'read';
    await harness.presets.update(preset.id, { version: 1, rules: [https] }, customer);
    expect(states(harness)).toEqual(['update_available', 'update_available']);

    const id = harness.store.assignments[0]['id'];

    await expect(harness.servicePresets.updateService('sub-1', 'item-1', id, customer)).rejects.toThrow(
      'not available',
    );
    await expect(harness.servicePresets.setOverrides('sub-1', 'item-1', id, {}, customer)).rejects.toThrow(
      'not available',
    );
    await expect(harness.servicePresets.detach('sub-1', 'item-1', id, customer)).rejects.toThrow('not available');
    await expect(harness.servicePresets.updateService('sub-1', 'item-1', id, admin)).resolves.toEqual(
      expect.objectContaining({ state: 'sync' }),
    );
  });
});
