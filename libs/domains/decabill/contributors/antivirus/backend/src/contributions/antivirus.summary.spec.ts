import { AntivirusSummary } from './antivirus.summary';

describe('AntivirusSummary', () => {
  const summaries = { findByItemId: jest.fn() };
  const summary = new AntivirusSummary(summaries as never);
  const service = { subscriptionId: 'sub-1', subscriptionItemId: 'item-1' };

  it('shows the last stored state', async () => {
    summaries.findByItemId.mockResolvedValue({
      installed: true,
      signatureVersion: '27500',
      signaturesUpdatedAt: new Date('2026-12-21T00:00:00Z'),
      lastScanAt: null,
      lastInfectedCount: 0,
      quarantineCount: 1,
      lastCollectedAt: new Date('2026-12-21T01:00:00Z'),
    });
    await expect(summary.getServiceSummary(service as never)).resolves.toEqual(
      expect.objectContaining({ installed: true, signatureVersion: '27500', quarantineCount: 1 }),
    );
  });
});
