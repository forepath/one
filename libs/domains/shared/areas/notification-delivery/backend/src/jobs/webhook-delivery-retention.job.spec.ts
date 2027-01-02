import type { WebhookDeliveryRetentionService } from '../services/webhook-delivery-retention.service';

import { webhookDeliveryRetentionJob, WebhookDeliveryRetentionRunner } from './webhook-delivery-retention.job';

describe('WebhookDeliveryRetentionRunner', () => {
  it('applies the retention of the webhook logs', async () => {
    const applyRetentionForAllEndpoints = jest.fn(async () => undefined);

    await new WebhookDeliveryRetentionRunner({
      applyRetentionForAllEndpoints,
    } as unknown as WebhookDeliveryRetentionService).run();

    expect(applyRetentionForAllEndpoints).toHaveBeenCalledTimes(1);
  });

  it('keeps its name and queue', () => {
    expect(webhookDeliveryRetentionJob).toMatchObject({
      unitName: 'webhook-delivery-retention.coordinator',
      queue: 'maintenance',
      handsOut: false,
    });
  });
});
