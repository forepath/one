import { createNetworkHarness } from '../../testing/network-harness.testing';

const customer = { userId: 'user-1', actorUserId: 'user-1' };
const https = { action: 'allow' as const, protocol: 'tcp' as const, port: '443' };
const smtp = { action: 'allow' as const, protocol: 'tcp' as const, port: '25' };
const both = [
  { subscriptionId: 'sub-1', itemId: 'item-1' },
  { subscriptionId: 'sub-2', itemId: 'item-2' },
];

async function rolledOut(actor: { userId?: string; asAdmin?: boolean } = customer) {
  const harness = createNetworkHarness();
  const preset = await harness.presets.create({ kind: 'firewall', name: 'Web', rules: [https, smtp] }, actor);

  await harness.presets.assign(preset.id, both, customer);
  await harness.rollout.run(preset.id);
  harness.applied.length = 0;

  return { harness, preset };
}

describe('NetworkManagerPresetRulesService', () => {
  it('shows the preset of a rule in the firewall', async () => {
    const { harness, preset } = await rolledOut();
    const overview = await harness.overview.getOverview('sub-1', 'item-1', customer);

    expect(overview.firewall.rules.filter((rule) => rule.managed).map((rule) => rule.preset?.name)).toEqual([
      'Web',
      'Web',
    ]);

    const presets = await harness.servicePresets.servicePresets('sub-1', 'item-1', customer);

    expect(presets.assigned).toEqual([expect.objectContaining({ presetId: preset.id, serviceName: 'Shop' })]);
    expect(presets.available).toEqual([]);
  });
});
