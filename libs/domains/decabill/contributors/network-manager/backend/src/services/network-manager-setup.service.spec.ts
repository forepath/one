import { detectOutput } from '../testing/network-detect.testing';
import { createServicesTest } from '../testing/network-services-test.testing';
import { parseNetworkHostState } from '../utils/detect/host-state.utils';

describe('NetworkManagerSetupService', () => {
  const { entriesRepository, host, rulesRepository, setup, subscriptionAddons, summariesRepository, reset } =
    createServicesTest();

  beforeEach(reset);

  describe('teardown', () => {
    it('removes Decabill rows at the end of the subscription without touching the server', async () => {
      await setup.teardown({ subscriptionId: 'sub-1', itemId: 'item-1', reason: 'subscription-teardown' });

      expect(rulesRepository.deleteBySubscriptionId).toHaveBeenCalledWith('sub-1');
      expect(entriesRepository.deleteBySubscriptionId).toHaveBeenCalledWith('sub-1');
      expect(host.runTooling).not.toHaveBeenCalled();
    });

    it('uninstalls on deactivation only when configured', async () => {
      await setup.teardown({ subscriptionId: 'sub-1', itemId: 'item-1', reason: 'deactivation', configDefaults: {} });
      expect(host.startTooling).not.toHaveBeenCalled();

      await setup.teardown({
        subscriptionId: 'sub-1',
        itemId: 'item-1',
        reason: 'deactivation',
        configDefaults: { NETWORK_UNINSTALL_ON_DEACTIVATION: 'TRUE' },
      });
      expect(host.startTooling).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'item-1' }),
        'uninstall',
        expect.any(Function),
      );
      expect(host.runTooling).not.toHaveBeenCalled();
      expect(rulesRepository.deleteBySubscriptionId).not.toHaveBeenCalled();
    });

    it('never fails a deactivation because of the uninstall', async () => {
      host.assertReachable.mockRejectedValueOnce(new Error('unreachable'));

      await expect(
        setup.teardown({
          subscriptionId: 'sub-1',
          itemId: 'item-1',
          reason: 'deactivation',
          configDefaults: { NETWORK_UNINSTALL_ON_DEACTIVATION: 'yes' },
        }),
      ).resolves.toBeUndefined();
    });
  });

  describe('readiness', () => {
    it('is pending while installing, failed after a failed install, ready from the summary', async () => {
      host.toolingRunKind.mockReturnValue('install');
      await expect(setup.getReadiness('sub-1', 'item-1')).resolves.toBe('pending');

      host.toolingRunKind.mockReturnValue(null);
      host.toolingFailure.mockReturnValue({ at: new Date(), message: 'exit 1' });
      await expect(setup.getReadiness('sub-1', 'item-1')).resolves.toBe('failed');

      host.toolingFailure.mockReturnValue(null);
      summariesRepository.findByItemId.mockResolvedValue({ toolingInstalled: true });
      await expect(setup.getReadiness('sub-1', 'item-1')).resolves.toBe('ready');
      expect(host.detect).not.toHaveBeenCalled();
    });

    it('checks the host live (cached) and restarts a lost install', async () => {
      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput({ tooling: 'missing' })));

      await expect(setup.getReadiness('sub-1', 'item-r1')).resolves.toBe('pending');
      expect(host.startTooling).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'item-1' }),
        'install',
        expect.any(Function),
      );
      await expect(setup.getReadiness('sub-1', 'item-r1')).resolves.toBe('pending');
      expect(host.detect).toHaveBeenCalledTimes(1);

      host.detect.mockResolvedValue(parseNetworkHostState(detectOutput()));
      await expect(setup.getReadiness('sub-1', 'item-r2')).resolves.toBe('ready');
      expect(summariesRepository.upsertSummary).toHaveBeenCalledWith(
        expect.objectContaining({ toolingInstalled: true }),
      );
    });

    it('peeks without side effects (no detection, no install start)', async () => {
      host.toolingRunKind.mockReturnValue(null);
      host.toolingFailure.mockReturnValue(null);
      summariesRepository.findByItemId.mockResolvedValue(null);
      await expect(setup.peekReadiness('item-p1')).resolves.toBe('pending');

      summariesRepository.findByItemId.mockResolvedValue({ toolingInstalled: true });
      await expect(setup.peekReadiness('item-p1')).resolves.toBe('ready');

      host.toolingFailure.mockReturnValue({ at: new Date(), message: 'exit 1' });
      await expect(setup.peekReadiness('item-p1')).resolves.toBe('failed');
      expect(host.detect).not.toHaveBeenCalled();
      expect(host.startTooling).not.toHaveBeenCalled();
    });

    it('is pending while the service or Network Manager is not active yet', async () => {
      subscriptionAddons.findActiveBySubscriptionId.mockResolvedValue([]);

      await expect(setup.getReadiness('sub-1', 'item-r3')).resolves.toBe('pending');
      expect(host.startTooling).not.toHaveBeenCalled();
    });
  });
});
