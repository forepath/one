import { createCollectWorld, type CollectWorld } from '../testing/interconnect-collect.testing';

describe('InterconnectCollectJob', () => {
  let world: CollectWorld;

  beforeEach(async () => {
    world = await createCollectWorld();
  });

  it('runs the tenant job: reachable servers, invitation expiry, history retention', async () => {
    const { changes, host, peerings, services } = world;
    const now = new Date();

    await services.job.run({ tenantId: 'default', now, source: 'addon', sourceKey: 'interconnect' });

    expect(host.detect).toHaveBeenCalledTimes(1);
    expect(peerings.expirePending).toHaveBeenCalledWith(now);
    expect(changes.deleteFinishedOlderThan).toHaveBeenCalled();
  });
});
