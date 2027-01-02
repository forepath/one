import { defineJob, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Injectable } from '@nestjs/common';

import { WEBHOOK_DELIVERY_RETENTION_COORDINATOR } from '../constants/notification-delivery.constants';
import { WebhookDeliveryRetentionService } from '../services/webhook-delivery-retention.service';

@Injectable()
export class WebhookDeliveryRetentionRunner implements JobRunner<object> {
  constructor(private readonly retention: WebhookDeliveryRetentionService) {}

  async run(): Promise<void> {
    await this.retention.applyRetentionForAllEndpoints();
  }
}

/** Deletes webhook delivery logs past the retention of their endpoint. */
export const webhookDeliveryRetentionJob = defineJob({
  name: 'webhook-delivery-retention',
  unitName: WEBHOOK_DELIVERY_RETENTION_COORDINATOR,
  queue: 'maintenance',
  schedule: { every: '1h', setting: 'WEBHOOK_DELIVERY_RETENTION_INTERVAL_MS' },
  run: WebhookDeliveryRetentionRunner,
  timeout: '15m',
});
