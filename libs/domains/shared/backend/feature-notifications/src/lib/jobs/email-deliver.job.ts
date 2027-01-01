import { defineJob, hashForJobId, type JobContext, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Inject, Injectable } from '@nestjs/common';
import type { Job } from 'bullmq';

import {
  EMAIL_DELIVER_JOB_NAME,
  EMAIL_DELIVER_MAX_ATTEMPTS,
  NOTIFICATIONS_MODULE_OPTIONS,
} from '../constants/notification.constants';
import type { EmailDeliverJobPayload } from '../interfaces/notification.interfaces';
import type { NotificationsModuleOptions } from '../interfaces/notifications-module.options';
import { EmailDeliveryService } from '../services/email-delivery.service';
import { resolveEmailDeliverJobPayload } from '../utils/resolve-email-deliver-job-payload';
import { runInNotificationScope } from '../utils/run-in-notification-scope';

@Injectable()
export class EmailDeliverRunner implements JobRunner<EmailDeliverJobPayload> {
  constructor(
    @Inject(NOTIFICATIONS_MODULE_OPTIONS) private readonly options: NotificationsModuleOptions,
    private readonly deliveries: EmailDeliveryService,
  ) {}

  async run(_payload: EmailDeliverJobPayload, { job }: JobContext): Promise<void> {
    const payload = resolveEmailDeliverJobPayload(job as Job<EmailDeliverJobPayload>);

    await runInNotificationScope(this.options, payload.scopeKey, () => this.deliveries.deliver(payload));
  }
}

/** One email. The history is short, because the payload belongs to a sign-in code or a document. */
export const emailDeliverJob = defineJob<EmailDeliverJobPayload>({
  name: 'email-deliver',
  unitName: EMAIL_DELIVER_JOB_NAME,
  queue: 'emails',
  id: ({ eventId, templateKey, to }) => ['email', eventId, templateKey, hashForJobId(to)],
  run: EmailDeliverRunner,
  attempts: EMAIL_DELIVER_MAX_ATTEMPTS,
  timeout: '3m',
  history: { completed: '1h', failed: '1d' },
  visible: ['eventId', 'eventType', 'templateKey'],
});
