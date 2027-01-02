import { createReconcileWorld, type ReconcileWorld } from '../../testing/interconnect-reconcile.testing';
import { ITEM_ID, SUB_ID, item } from '../../testing/interconnect-rows.testing';

describe('InterconnectMemberStatusService', () => {
  let world: ReconcileWorld;

  beforeEach(async () => {
    world = await createReconcileWorld();
  });

  it('resolves notices with recovery notices (joined, WireGuard available) and raises them on failure', async () => {
    const { notify, sink, services } = world;

    expect(await services.reconciler.reconcileItem(ITEM_ID)).toBe('applied');
    expect(sink.forModule).toHaveBeenCalledWith('interconnect', { subscriptionId: SUB_ID, itemId: ITEM_ID });
    expect(notify.resolve).toHaveBeenCalledWith({
      code: 'interconnect.join_failed',
      recovery: { defaultMessage: expect.objectContaining({ en: 'The server joined its Interconnect network.' }) },
    });

    services.tooling.notifyWireguard(item() as never, true);
    expect(notify.resolve).toHaveBeenCalledWith({
      code: 'interconnect.wireguard_unavailable',
      recovery: { defaultMessage: expect.objectContaining({ en: 'WireGuard is available on this server again.' }) },
    });

    services.tooling.notifyWireguard(item() as never, false);
    expect(notify).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'interconnect.wireguard_unavailable', severity: 'warning' }),
    );
  });
});
