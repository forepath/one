import { UpdateManagerSummary } from './update-manager.summary';

describe('UpdateManagerSummary', () => {
  const summaries = { findByItemId: jest.fn() };
  const summary = new UpdateManagerSummary(summaries as never);
  const service = { subscriptionId: 'sub-1', subscriptionItemId: 'item-1' };

  it('shows the last stored check', async () => {
    const state = { pendingCount: 2, securityCount: 1, rebootRequired: true, automaticUpdates: 'security' };

    summaries.findByItemId.mockResolvedValue({ ...state, lastCheckedAt: new Date('2026-12-21T01:00:00Z') });
    await expect(summary.getServiceSummary(service as never)).resolves.toEqual({
      ...state,
      lastCheckedAt: '2026-12-21T01:00:00.000Z',
    });
  });

  it('shows nothing before the first check', async () => {
    summaries.findByItemId.mockResolvedValue(null);
    await expect(summary.getServiceSummary(service as never)).resolves.toBeNull();
  });
});
