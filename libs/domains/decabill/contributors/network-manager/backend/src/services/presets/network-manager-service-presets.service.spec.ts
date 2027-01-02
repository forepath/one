import { createNetworkHarness, settle } from '../../testing/network-harness.testing';
import { parseNetworkHostState } from '../../utils/detect/host-state.utils';

const customer = { userId: 'user-1', actorUserId: 'user-1' };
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

async function rolledOut(actor: { userId?: string; asAdmin?: boolean } = customer) {
  const harness = createNetworkHarness();
  const preset = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https, smtp] }, actor);

  await harness.presets.assign(preset.id, both, customer);
  await harness.rollout.run(preset.id);
  harness.applied.length = 0;

  return { harness, preset };
}

describe('NetworkManagerServicePresetsService', () => {
  const ips = { mode: 'block' as const, protections: [{ key: 'nginx-auth' as const, enabled: true }] };

  it('hands a shared rule over to the other preset', async () => {
    const { harness, preset } = await rolledOut();
    const other = await harness.presets.create({ kind: 'firewall', name: 'Other', rules: [smtp] }, customer);
    const second = await harness.servicePresets.assignToService('sub-1', 'item-1', other.id, customer);

    expect(second.issues).toEqual([expect.objectContaining({ code: 'duplicate' })]);
    await harness.presets.update(preset.id, { version: 1, rules: [{ ...https, id: preset.rules?.[0].id }] }, customer);
    await harness.rollout.run(preset.id);

    const mail = harness.store.rules.find((row) => row['itemId'] === 'item-1' && row['spec'].portFrom === 25);

    expect(mail?.['presetAssignmentId']).toBe(second.id);
  });

  it('a failed assignment from the service leaves nothing behind', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https] }, customer);

    harness.outcomes.push({ outcome: 'rollback_pending' });
    await expect(harness.servicePresets.assignToService('sub-1', 'item-1', preset.id, customer)).rejects.toThrow(
      'rolled back',
    );
    expect(harness.store.assignments).toEqual([]);
    expect(harness.store.rules).toEqual([]);
  });

  describe('assigning from the service', () => {
    const start = async (actor: { userId?: string; asAdmin?: boolean } = customer) => {
      const harness = createNetworkHarness();
      const preset = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https] }, actor);

      return { harness, preset };
    };
    const duringChange = (harness: Harness, work: () => Promise<unknown>) => {
      const apply = harness.host.applyWithConfirmation.getMockImplementation();

      harness.host.applyWithConfirmation.mockImplementationOnce(async (item, change) => {
        await work();

        return await (apply as NonNullable<typeof apply>)(item, change);
      });
    };

    it('is not taken by a rollout that runs already', async () => {
      const { harness, preset } = await start();

      harness.store.presets[0]['rolloutState'] = 'running';
      duringChange(harness, () => harness.rollout.run(preset.id));
      await harness.servicePresets.assignToService('sub-1', 'item-1', preset.id, customer);
      expect(harness.applied).toHaveLength(1);
      expect(harness.store.assignments).toEqual([expect.objectContaining({ state: 'sync', rolloutHeld: false })]);
    });

    it('changes nothing when the preset was removed while the change waited', async () => {
      const { harness, preset } = await start();

      harness.host.detect.mockImplementationOnce(async () => {
        harness.store.assignments.length = 0;

        return parseNetworkHostState(harness.hostState.detect);
      });
      await expect(harness.servicePresets.assignToService('sub-1', 'item-1', preset.id, customer)).rejects.toThrow(
        'not found',
      );
      expect(harness.applied).toEqual([]);
      expect(harness.store.rules).toEqual([]);
    });

    it('records the rules as own ones when the assignment goes during the change', async () => {
      const { harness, preset } = await start();

      duringChange(harness, async () => (harness.store.assignments.length = 0));
      await expect(harness.servicePresets.assignToService('sub-1', 'item-1', preset.id, customer)).rejects.toThrow(
        'not found',
      );
      expect(harness.applied).toHaveLength(1);
      expect(harness.store.rules).toEqual([expect.objectContaining({ presetAssignmentId: null, presetRuleId: null })]);
    });

    it('waits after a failure of a provided preset as well', async () => {
      const { harness, preset } = await start(admin);

      harness.store.rollouts.push({ presetId: preset.id, ownerUserId: 'user-1', failedAt: new Date() });
      await expect(
        harness.servicePresets.assignToService('sub-1', 'item-1', preset.id, customer),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'NETWORK_PRESET_COOLDOWN' }),
      });
      expect(harness.store.assignments).toEqual([]);
    });
  });

  it('refuses detaching while a change runs, here or on another API replica', async () => {
    const { harness } = await rolledOut();
    const detach = () => harness.servicePresets.detach('sub-1', 'item-1', harness.store.assignments[0]['id'], customer);
    const running = { response: expect.objectContaining({ code: 'NETWORK_CHANGE_RUNNING' }) };

    harness.host.tryBeginChange.mockReturnValueOnce(false);
    await expect(detach()).rejects.toMatchObject(running);
    harness.changesRepository.listRecentByItemId.mockResolvedValueOnce([{ status: 'pending', createdAt: new Date() }]);
    await expect(detach()).rejects.toMatchObject(running);
    expect(harness.store.assignments).toHaveLength(2);

    // A change whose process is gone does not block for good.
    harness.changesRepository.listRecentByItemId.mockResolvedValueOnce([
      { status: 'pending', createdAt: new Date(Date.now() - 6 * 60_000) },
    ]);
    await detach();
    expect(harness.store.assignments).toHaveLength(1);
  });

  it('detaching keeps the rules as own rules; only then the preset can be deleted', async () => {
    const { harness, preset } = await rolledOut();

    await expect(harness.presets.remove(preset.id, customer)).rejects.toThrow('used by services');

    for (const [index, assignment] of [...harness.store.assignments].entries()) {
      await harness.servicePresets.detach(both[index].subscriptionId, both[index].itemId, assignment['id'], customer);
    }

    expect(harness.applied).toHaveLength(0);
    expect(harness.store.rules.every((row) => row['presetAssignmentId'] === null)).toBe(true);
    expect(ports(harness, 'item-1')).toEqual([443, 25]);
    await harness.presets.remove(preset.id, customer);
    expect(harness.store.presets).toEqual([]);
  });

  it('keeps the settings after detaching; switching off detaches as well', async () => {
    const harness = createNetworkHarness();
    const preset = await harness.presets.create({ kind: 'ips', name: 'Block', ips }, customer);

    await harness.presets.assign(preset.id, both, customer);
    await harness.rollout.run(preset.id);
    await harness.servicePresets.detach('sub-1', 'item-1', harness.store.assignments[0]['id'], customer);
    expect(harness.store.ips[0]['config'].mode).toBe('block');

    await harness.ips.disable('sub-2', 'item-2', customer);
    await settle();
    expect(harness.store.assignments).toEqual([]);
    expect(harness.store.ips[1]['status']).toBe('off');
  });
});
