import { ContainerManagerSummary } from './container-manager.summary';

describe('ContainerManagerSummary', () => {
  const summaries = { findByItemId: jest.fn() };
  const summary = new ContainerManagerSummary(summaries as never);
  const ctx = { subscriptionItemId: 'item-1' } as never;

  it('shows the stored counts', async () => {
    const stored = { containerCount: 3, healthyCount: 2, lastCollectedAt: '2026-12-21T10:00:00.000Z' };

    summaries.findByItemId.mockResolvedValue(stored);

    await expect(summary.getServiceSummary(ctx)).resolves.toEqual(stored);
    expect(summaries.findByItemId).toHaveBeenCalledWith('item-1');
  });

  it('starts with nothing', async () => {
    summaries.findByItemId.mockResolvedValue(null);

    await expect(summary.getServiceSummary(ctx)).resolves.toEqual({
      containerCount: 0,
      healthyCount: 0,
      lastCollectedAt: null,
    });
  });
});
