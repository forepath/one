import { defineJob, type JobContext, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Inject, Injectable } from '@nestjs/common';
import type { Job } from 'bullmq';

import { WEBHOOK_DELIVER_JOB_NAME, WEBHOOK_DELIVER_MAX_ATTEMPTS } from '../constants/notification-delivery.constants';
import { NOTIFICATION_DELIVERY_OPTIONS } from '../constants/notification-delivery.tokens';
import { WebhookDeliveryService } from '../services/webhook-delivery.service';
import type { WebhookDeliverJobPayload } from '../types/delivery.types';
import type { ResolvedDeliveryOptions } from '../types/notification-delivery-options.types';
import { runInNotificationScope } from '../utils/notification-scope.utils';
import { resolveWebhookDeliverJobPayload } from '../utils/webhook-job-payload.utils';

@Injectable()
export class WebhookDeliverRunner implements JobRunner<WebhookDeliverJobPayload> {
  constructor(
    @Inject(NOTIFICATION_DELIVERY_OPTIONS) private readonly options: ResolvedDeliveryOptions,
    private readonly deliveries: WebhookDeliveryService,
  ) {}

  async run(_payload: WebhookDeliverJobPayload, { job }: JobContext): Promise<void> {
    const payload = resolveWebhookDeliverJobPayload(job as Job<WebhookDeliverJobPayload>);

    await runInNotificationScope(this.options, payload.scopeKey, () => this.deliveries.deliver(payload));
  }
}

/** One message to one endpoint. Receivers belong to others and may answer slowly. */
export const webhookDeliverJob = defineJob<WebhookDeliverJobPayload>({
  name: 'webhook-deliver',
  unitName: WEBHOOK_DELIVER_JOB_NAME,
  queue: 'webhooks',
  id: ({ eventId, endpointId }) => ['webhook', eventId, endpointId],
  run: WebhookDeliverRunner,
  attempts: WEBHOOK_DELIVER_MAX_ATTEMPTS,
  timeout: '2m',
  visible: ['endpointId', 'eventId', 'eventType'],
});
