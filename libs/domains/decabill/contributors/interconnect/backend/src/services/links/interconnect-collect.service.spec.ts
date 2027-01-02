import { createCollectWorld, detect, type CollectWorld } from '../../testing/interconnect-collect.testing';
import { KEY_B, item, ITEM_ID, SUB_ID } from '../../testing/interconnect-rows.testing';

describe('InterconnectCollectService', () => {
  let world: CollectWorld;

  beforeEach(async () => {
    world = await createCollectWorld();
  });

  it('forces a host change on drift (missing link interface) and follows key / WireGuard changes', async () => {
    const { summaries, host, reconciler, services } = world;

    host.detect.mockResolvedValue(detect({ links: [], publicKey: KEY_B, wireguardAvailable: false }));

    await services.collect.collectItem(item() as never);

    expect(summaries.upsert).toHaveBeenCalledWith(
      ITEM_ID,
      SUB_ID,
      expect.objectContaining({ appliedHash: null, wireguardAvailable: false }),
    );
    expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_ID]);
    expect(reconciler.updatePublicKey).toHaveBeenCalledWith(ITEM_ID, KEY_B);
    expect(reconciler.notifyWireguard).toHaveBeenCalledWith(expect.anything(), false);
  });

  it('reconciles right away when FRR became available (the desired state now includes the FRR configuration)', async () => {
    const { host, reconciler, services } = world;
    const base = detect();

    host.detect.mockResolvedValue({ ...base, frr: { ...(base as { frr: object }).frr, installed: true } });

    await services.collect.collectItem(item() as never);

    expect(reconciler.trigger).toHaveBeenCalledWith([ITEM_ID]);
  });
});
