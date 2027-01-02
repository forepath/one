import { CHANGE_ID, detectOutput } from '../testing/network-detect.testing';
import { createServicesTest, customer } from '../testing/network-services-test.testing';
import { parseNetworkHostState } from '../utils/detect/host-state.utils';

describe('NetworkManagerReconcileService', () => {
  const { changesRepository, events, firewall, host, overview, reset } = createServicesTest();

  beforeEach(reset);

  describe('reconciliation', () => {
    const OTHER_ID = '9d0e1f2a-3b4c-4d5e-8f6a-7b8c9d0e1f2a';

    it('records rollbacks the host did by itself (once)', async () => {
      changesRepository.listOpenByItemId.mockResolvedValue([
        { id: CHANGE_ID, subscriptionId: 'sub-1', kind: 'firewall.enable', status: 'rollback_pending' },
      ]);
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ pending: `${CHANGE_ID}.rolledback` })));

      await overview.getOverview('sub-1', 'item-1', customer);

      expect(changesRepository.transitionStatus).toHaveBeenCalledWith(
        CHANGE_ID,
        ['pending', 'rollback_pending'],
        'rolled_back',
      );
      expect(events.publish).toHaveBeenCalledWith(
        'network_change.rolled_back',
        { subscriptionId: 'sub-1', itemId: 'item-1', changeId: CHANGE_ID, kind: 'firewall.enable' },
        'user-1',
      );
      expect(host.cleanupMarkers).toHaveBeenCalledWith(expect.anything(), [CHANGE_ID]);
      expect(host.recoverStaleChanges).not.toHaveBeenCalled();
    });

    it('does not publish again when a concurrent reconciliation already recorded the rollback', async () => {
      changesRepository.listOpenByItemId.mockResolvedValue([
        { id: CHANGE_ID, subscriptionId: 'sub-1', kind: 'firewall.enable', status: 'rollback_pending' },
      ]);
      changesRepository.transitionStatus.mockResolvedValue(false);
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ pending: `${CHANGE_ID}.rolledback` })));

      await overview.getOverview('sub-1', 'item-1', customer);

      expect(events.publish).not.toHaveBeenCalledWith(
        'network_change.rolled_back',
        expect.anything(),
        expect.anything(),
      );
    });

    it('rolls back stale pending changes whose timer is gone (e.g. after a reboot)', async () => {
      changesRepository.listOpenByItemId.mockResolvedValue([
        { id: CHANGE_ID, subscriptionId: 'sub-1', kind: 'route.add', status: 'rollback_pending' },
      ]);
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ pending: `${CHANGE_ID}.pending` })));
      host.recoverStaleChanges.mockResolvedValue([CHANGE_ID]);

      await overview.getOverview('sub-1', 'item-1', customer);

      expect(host.recoverStaleChanges).toHaveBeenCalled();
      expect(changesRepository.transitionStatus).toHaveBeenCalledWith(
        CHANGE_ID,
        ['pending', 'rollback_pending'],
        'rolled_back',
      );
      expect(events.publish).toHaveBeenCalledWith(
        'network_change.rolled_back',
        expect.objectContaining({ changeId: CHANGE_ID }),
        'user-1',
      );
    });

    it('lets a change through once the stale change was rolled back, and refuses while a rollback timer runs', async () => {
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ pending: `${CHANGE_ID}.pending` })));
      host.recoverStaleChanges.mockResolvedValue([CHANGE_ID]);

      await expect(firewall.disableFirewall('sub-1', 'item-1', customer)).resolves.toEqual({
        changeId: CHANGE_ID,
        status: 'applied',
      });

      host.recoverStaleChanges.mockResolvedValue([]);
      await expect(firewall.disableFirewall('sub-1', 'item-1', customer)).rejects.toThrow(
        'still waiting for its rollback',
      );
    });

    it('settles changes left pending by an API restart from the host markers', async () => {
      changesRepository.listOpenByItemId.mockResolvedValue([
        { id: CHANGE_ID, subscriptionId: 'sub-1', kind: 'route.add', status: 'pending' },
        { id: OTHER_ID, subscriptionId: 'sub-1', kind: 'route.add', status: 'pending' },
      ]);
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ pending: `${CHANGE_ID}.confirmed` })));

      await overview.getOverview('sub-1', 'item-1', customer);

      expect(changesRepository.transitionStatus).toHaveBeenCalledWith(
        CHANGE_ID,
        ['pending', 'rollback_pending'],
        'applied',
        {
          confirmedAt: expect.any(Date),
        },
      );
      expect(changesRepository.transitionStatus).toHaveBeenCalledWith(
        OTHER_ID,
        ['pending', 'rollback_pending'],
        'failed',
        {
          error: 'Outcome unknown',
        },
      );
      expect(host.cleanupMarkers).toHaveBeenCalledWith(expect.anything(), [CHANGE_ID]);
    });

    it('keeps the markers of a recent pending change (its own request records the outcome)', async () => {
      changesRepository.listByIdsAndItemId.mockResolvedValue([
        { id: CHANGE_ID, subscriptionId: 'sub-1', kind: 'route.add', status: 'pending', createdAt: new Date() },
      ]);
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ pending: `${CHANGE_ID}.confirmed` })));

      await overview.getOverview('sub-1', 'item-1', customer);

      expect(changesRepository.transitionStatus).not.toHaveBeenCalled();
      expect(host.cleanupMarkers).toHaveBeenCalledWith(expect.anything(), []);
    });
  });
});
