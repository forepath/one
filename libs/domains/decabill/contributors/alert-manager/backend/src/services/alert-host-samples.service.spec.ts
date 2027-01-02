import { later, NOW } from '../testing/alert-fixtures.testing';
import { setup } from '../testing/alert-services.testing';

describe('AlertHostSamplesService', () => {
  const output = 'DECABILL_HOST_METRICS\ncpu=5\nload1=1\n';

  it('collects server metrics only where no agent reports them', async () => {
    const { agents, agentSamples, hostSamples, node, samplesRepository } = setup();
    const collected = () => samplesRepository.addSample.mock.calls.map(([itemId]) => itemId);

    node.exec.mockResolvedValue({ stdout: output });
    agents.push({ subscriptionItemId: 'item-a', status: 'enrolled' });
    agentSamples.push({ collectedAt: NOW });
    await hostSamples.collectTenant(NOW);
    expect(collected()).toEqual(['item-b', 'item-x']);
    // An agent that stopped reporting is replaced.
    agentSamples.length = 0;
    await hostSamples.collectTenant(later(5));
    expect(collected()).toContain('item-a');
  });

  it('asks unreachable servers less often', async () => {
    const { hostSamples, node } = setup();

    node.exec.mockRejectedValue(new Error('timeout'));
    await hostSamples.collectTenant(NOW);
    await hostSamples.collectTenant(later(5));
    expect(node.exec).toHaveBeenCalledTimes(3);
    await hostSamples.collectTenant(later(15));
    expect(node.exec).toHaveBeenCalledTimes(6);
  });
});
