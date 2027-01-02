import { deliverySettings } from '../testing/notification-delivery.testing';

import { resolveRetentionCutoff, resolveWebhookDeliveryLogRetentionPolicy } from './webhook-log-retention.utils';

describe('webhook-delivery-log-retention.utils', () => {
  it('uses the defaults for endpoints without own values', () => {
    expect(
      resolveWebhookDeliveryLogRetentionPolicy(
        { deliveryLogRetentionDays: null, deliveryLogMaxEntries: null },
        deliverySettings(),
      ),
    ).toEqual({ retentionDays: 30, maxEntries: 500 });
  });

  it('respects endpoint-specific retention settings', () => {
    expect(
      resolveWebhookDeliveryLogRetentionPolicy(
        {
          deliveryLogRetentionDays: 7,
          deliveryLogMaxEntries: 100,
        },
        deliverySettings(),
      ),
    ).toEqual({ retentionDays: 7, maxEntries: 100 });
  });

  it('computes retention cutoff from days', () => {
    const now = Date.UTC(2026, 6, 15, 12, 0, 0);
    const cutoff = resolveRetentionCutoff(30, now);

    expect(cutoff.toISOString()).toBe('2026-06-15T12:00:00.000Z');
  });
});
