import { createNetworkHarness } from '../../testing/network-harness.testing';

const customer = { userId: 'user-1', actorUserId: 'user-1' };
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

describe('NetworkManagerPresetApplyService', () => {
  it('a changed preset reaches servers without overrides by itself; the others wait and keep their overrides', async () => {
    const { harness, preset } = await rolledOut();
    const [first] = harness.store.assignments;
    const [webRule, mailRule] = preset.rules ?? [];

    await harness.servicePresets.setOverrides('sub-1', 'item-1', first['id'], { [mailRule.id]: false }, customer);
    expect(ports(harness, 'item-1')).toEqual([443]);
    expect(states(harness)).toEqual(['sync', 'sync']);

    await harness.presets.update(
      preset.id,
      {
        version: 1,
        rules: [
          { ...https, id: webRule.id },
          { ...smtp, id: mailRule.id },
          { ...https, port: '8443' },
        ],
      },
      customer,
    );
    expect(states(harness)).toEqual(['update_available', 'pending']);
    harness.applied.length = 0;
    await harness.rollout.run(preset.id);
    expect(harness.applied.map(({ itemId }) => itemId)).toEqual(['item-2']);
    expect(ports(harness, 'item-2')).toEqual([443, 25, 8443]);
    expect(ports(harness, 'item-1')).toEqual([443]);

    // Overrides work on the version the server has, without pulling the update.
    await harness.servicePresets.setOverrides(
      'sub-1',
      'item-1',
      first['id'],
      { [webRule.id]: false, [mailRule.id]: false },
      customer,
    );
    expect(ports(harness, 'item-1')).toEqual([]);
    expect(states(harness)[0]).toBe('update_available');
    await harness.servicePresets.setOverrides('sub-1', 'item-1', first['id'], { [mailRule.id]: false }, customer);

    const updated = await harness.servicePresets.updateService('sub-1', 'item-1', first['id'], customer);

    expect(updated).toEqual(
      expect.objectContaining({ state: 'sync', overrides: { [mailRule.id]: false }, appliedVersion: 2 }),
    );
    expect(ports(harness, 'item-1')).toEqual([443, 8443]);
  });

  it('never blocks a protected port and reports rules without effect', async () => {
    const harness = createNetworkHarness();

    await harness.firewall.createRule('sub-1', 'item-1', https, customer);

    const preset = await harness.presets.create(
      {
        kind: 'firewall',
        name: 'Strict',
        rules: [{ action: 'deny', protocol: 'tcp', port: '22' }, https, { ...smtp, inInterface: 'eth9' }],
      },
      customer,
    );
    const assigned = await harness.servicePresets.assignToService('sub-1', 'item-1', preset.id, customer);

    expect(assigned.state).toBe('sync');
    expect(assigned.issues.map(({ code }) => code)).toEqual(['protected_port', 'duplicate', 'interface_missing']);
    expect(ports(harness, 'item-1')).toEqual([443]);

    // The own rule goes: the preset needs it, so it takes the rule over and the port stays open.
    const ownRule = harness.store.rules[0];

    harness.applied.length = 0;
    await harness.firewall.deleteRule('sub-1', 'item-1', ownRule['id'], customer);
    expect(harness.applied).toHaveLength(0);
    expect(harness.store.rules[0]['presetAssignmentId']).toBe(assigned.id);
    expect(harness.store.assignments[0]['issues'].map(({ code }: { code: string }) => code)).toEqual([
      'protected_port',
      'interface_missing',
    ]);
    await expect(harness.firewall.deleteRule('sub-1', 'item-1', ownRule['id'], customer)).rejects.toThrow('preset');
  });

  it('keeps rules of Interconnect untouched', async () => {
    const harness = createNetworkHarness();

    await harness.ownedChanges.applyOwnedChange(
      'sub-1',
      'item-1',
      { module: 'interconnect', ref: 'link-1' },
      {
        kind: 'interconnect.link',
        addRules: [https],
      },
    );

    const preset = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https] }, customer);
    const { id, issues } = await harness.servicePresets.assignToService('sub-1', 'item-1', preset.id, customer);

    expect(issues).toEqual([]);
    harness.applied.length = 0;
    await harness.servicePresets.setOverrides('sub-1', 'item-1', id, { [preset.rules?.[0].id ?? '']: false }, customer);
    // The host rule is still needed by Interconnect.
    expect(harness.applied).toHaveLength(0);
    expect(harness.store.rules).toEqual([expect.objectContaining({ ownerModule: 'interconnect' })]);
  });
});
