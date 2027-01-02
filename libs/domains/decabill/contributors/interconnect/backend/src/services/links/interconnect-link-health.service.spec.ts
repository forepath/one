import { createCollectWorld, detect, type CollectWorld } from '../../testing/interconnect-collect.testing';
import { item, SUB_ID, ITEM_ID, USER_ID, link } from '../../testing/interconnect-rows.testing';

describe('InterconnectLinkHealthService', () => {
  let world: CollectWorld;

  beforeEach(async () => {
    world = await createCollectWorld();
  });

  it('records link health, publishes link.up on the transition and stores metric samples', async () => {
    const { links, samples, events, notify, sink, services } = world;

    await services.collect.collectItem(item() as never);

    expect(links.updateHealth).toHaveBeenCalledWith(
      'l1',
      expect.objectContaining({ status: 'up', rxBytes: 1000, txBytes: 2000 }),
    );
    expect(events.linkUp).toHaveBeenCalledWith(
      USER_ID,
      expect.objectContaining({ linkId: 'l1', interfaceName: 'dic-0a1b2c3d' }),
    );
    expect(notify.resolve).toHaveBeenCalledWith({
      code: 'interconnect.link_down',
      recovery: { defaultMessage: expect.objectContaining({ en: expect.stringContaining('up again') }) },
    });
    // down -> up: the action center refreshes its "links down" to-dos.
    expect(sink.signalStateChange).toHaveBeenCalledTimes(1);
    expect(samples.addSamples).toHaveBeenCalledWith(
      { subscriptionId: SUB_ID, itemId: ITEM_ID, subscriptionAddonId: 'sa-1' },
      expect.arrayContaining([
        expect.objectContaining({ chartKey: 'interconnect_links_up', seriesKey: 'up', value: 1 }),
        expect.objectContaining({ chartKey: 'interconnect_handshake_age', seriesKey: 'dic-0a1b2c3d' }),
      ]),
    );
  });

  it('publishes link.down with a notice when a link went down', async () => {
    const { links, host, events, notify, sink, services } = world;

    links.updateHealth.mockResolvedValue('up');
    host.detect.mockResolvedValue(detect({ wireguard: [] }));

    await services.collect.collectItem(item() as never);

    expect(events.linkDown).toHaveBeenCalledWith(USER_ID, expect.objectContaining({ linkId: 'l1' }));
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'interconnect.link_down', severity: 'warning' }),
    );
    expect(sink.signalStateChange).toHaveBeenCalledTimes(1);
  });

  it('does not refresh the action center while the link state stays the same', async () => {
    const { links, sink, services } = world;

    links.updateHealth.mockResolvedValue('up');

    await services.collect.collectItem(item() as never);

    expect(sink.signalStateChange).not.toHaveBeenCalled();
  });

  it('reports health from side A only (the other end skips)', async () => {
    const { links, services } = world;

    links.listByMemberIds.mockResolvedValue([link('l1', 'm2', 'm1')]);

    await services.collect.collectItem(item() as never);

    expect(links.updateHealth).not.toHaveBeenCalled();
  });
});
