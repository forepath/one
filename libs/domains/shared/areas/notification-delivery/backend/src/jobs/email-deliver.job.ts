import { defineJob, hashForJobId, type JobContext, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Inject, Injectable } from '@nestjs/common';
import type { Job } from 'bullmq';

import { EMAIL_DELIVER_JOB_NAME, EMAIL_DELIVER_MAX_ATTEMPTS } from '../constants/notification-delivery.constants';
import { NOTIFICATION_DELIVERY_OPTIONS } from '../constants/notification-delivery.tokens';
import { EmailDeliveryService } from '../services/email-delivery.service';
import type { EmailDeliverJobPayload } from '../types/delivery.types';
import type { ResolvedDeliveryOptions } from '../types/notification-delivery-options.types';
import { resolveEmailDeliverJobPayload } from '../utils/email-job-payload.utils';
import { runInNotificationScope } from '../utils/notification-scope.utils';

@Injectable()
export class EmailDeliverRunner implements JobRunner<EmailDeliverJobPayload> {
  constructor(
    @Inject(NOTIFICATION_DELIVERY_OPTIONS) private readonly options: ResolvedDeliveryOptions,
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
