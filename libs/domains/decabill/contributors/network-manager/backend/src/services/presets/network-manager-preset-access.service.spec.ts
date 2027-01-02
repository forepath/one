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

const states = (harness: Harness) => harness.store.assignments.map((row) => row['state']);

async function rolledOut(actor: { userId?: string; asAdmin?: boolean } = customer) {
  const harness = createNetworkHarness();
  const preset = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https, smtp] }, actor);

  await harness.presets.assign(preset.id, both, customer);
  await harness.rollout.run(preset.id);
  harness.applied.length = 0;

  return { harness, preset };
}

describe('NetworkManagerPresetAccessService', () => {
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

  const ips = { mode: 'block' as const, protections: [{ key: 'nginx-auth' as const, enabled: true }] };

  it('hides presets of other customers and keeps provided ones read-only', async () => {
    const harness = createNetworkHarness();
    const own = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https] }, customer);
    const provided = await harness.presets.create({ kind: 'firewall', name: 'Base', rules: [smtp] }, admin);

    await expect(harness.presets.get(own.id, stranger)).rejects.toThrow('not found');
    await expect(harness.presets.update(own.id, { version: 1, name: 'x' }, stranger)).rejects.toThrow('not found');
    await expect(harness.presets.remove(own.id, stranger)).rejects.toThrow('not found');
    expect((await harness.presets.list('firewall', stranger)).map(({ id }) => id)).toEqual([provided.id]);
    await expect(harness.presets.get(provided.id, stranger)).resolves.toEqual(
      expect.objectContaining({ provided: true, readOnly: true }),
    );
    await expect(harness.presets.update(provided.id, { version: 1, name: 'x' }, stranger)).rejects.toThrow(
      'cannot be changed',
    );
    await expect(harness.presets.remove(provided.id, stranger)).rejects.toThrow('cannot be changed');
    expect(await harness.presets.list('firewall', admin)).toHaveLength(2);
  });

  it('lets the customer queue a server again only some time after the failure, admins at any time', async () => {
    const { harness, preset } = await halted();
    const cooldown = { response: expect.objectContaining({ code: 'NETWORK_PRESET_COOLDOWN' }) };

    harness.trigger.mockClear();
    await expect(harness.presets.resumeRollout(preset.id, customer)).rejects.toMatchObject(cooldown);
    // Detaching and assigning again is no way around it.
    await harness.servicePresets.detach('sub-1', 'item-1', harness.store.assignments[0]['id'], customer);
    await expect(harness.presets.assign(preset.id, [both[0]], customer)).rejects.toMatchObject(cooldown);
    expect(states(harness)).toEqual(['pending', 'sync']);
    expect(harness.trigger).not.toHaveBeenCalled();

    await harness.presets.resumeRollout(preset.id, admin);
    await harness.rollout.run(preset.id);
    expect(states(harness)).toEqual(['sync', 'sync']);
    // The success ends the pause.
    await expect(harness.presets.assign(preset.id, [both[0]], customer)).resolves.toEqual({
      assigned: 1,
      skipped: 0,
    });
  });

  it('a failed provided preset cannot be queued again at once from the service either', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'ips', name: 'Block', ips }, admin);
    const cooldown = { response: expect.objectContaining({ code: 'NETWORK_PRESET_COOLDOWN' }) };

    await harness.servicePresets.assignToService('sub-1', 'item-1', preset.id, customer);
    harness.outcomes.push({ outcome: 'failed', error: 'not valid' });
    await harness.rollout.run(preset.id);

    const id = harness.store.assignments[0]['id'];

    await expect(harness.servicePresets.updateService('sub-1', 'item-1', id, customer)).rejects.toMatchObject(cooldown);
    await expect(harness.servicePresets.assignToService('sub-2', 'item-2', preset.id, customer)).rejects.toMatchObject(
      cooldown,
    );
    await expect(harness.servicePresets.assignToService('sub-3', 'item-3', preset.id, stranger)).resolves.toBeDefined();
  });
});
