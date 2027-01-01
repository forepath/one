import { defineJob, type JobContext, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Inject, Injectable } from '@nestjs/common';
import type { Job } from 'bullmq';

import {
  NOTIFICATIONS_MODULE_OPTIONS,
  WEBHOOK_DELIVER_JOB_NAME,
  WEBHOOK_DELIVER_MAX_ATTEMPTS,
} from '../constants/notification.constants';
import type { WebhookDeliverJobPayload } from '../interfaces/notification.interfaces';
import type { NotificationsModuleOptions } from '../interfaces/notifications-module.options';
import { WebhookDeliveryService } from '../services/webhook-delivery.service';
import { resolveWebhookDeliverJobPayload } from '../utils/resolve-webhook-deliver-job-payload';
import { runInNotificationScope } from '../utils/run-in-notification-scope';

@Injectable()
export class WebhookDeliverRunner implements JobRunner<WebhookDeliverJobPayload> {
  constructor(
    @Inject(NOTIFICATIONS_MODULE_OPTIONS) private readonly options: NotificationsModuleOptions,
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
