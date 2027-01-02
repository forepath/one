import { NetworkManagerSummary } from './network-manager.summary';

describe('NetworkManagerSummary', () => {
  const summariesRepository = { findByItemId: jest.fn() };
  const summary = new NetworkManagerSummary(summariesRepository as never);
  const ctx = { subscriptionItemId: 'item-1' } as never;
  const stored = {
    toolingInstalled: true,
    firewallBackend: 'ufw',
    ruleCount: 4,
    interfaceCount: 2,
    lastCollectedAt: '2026-12-21T10:00:00.000Z',
  };

  it('shows the stored state', async () => {
    summariesRepository.findByItemId.mockResolvedValue({ ...stored, dockerDetected: false });

    await expect(summary.getServiceSummary(ctx)).resolves.toEqual(stored);
    expect(summariesRepository.findByItemId).toHaveBeenCalledWith('item-1');
  });

  it('starts with nothing', async () => {
    summariesRepository.findByItemId.mockResolvedValue(null);

    await expect(summary.getServiceSummary(ctx)).resolves.toEqual({
      toolingInstalled: false,
      firewallBackend: null,
      ruleCount: 0,
      interfaceCount: 0,
      lastCollectedAt: null,
    });
  });
});
