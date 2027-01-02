import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { SubscriptionRenewalReminderJobHandler } from '../services/subscription-renewal-reminder.job-handler';

export interface RenewalReminderPayload {
  tenantId: string;
  subscriptionId: string;
  periodKey: string;
}

@Injectable()
export class RenewalReminderFinder implements JobFinder<FoundPayload<RenewalReminderPayload>> {
  constructor(private readonly handler: SubscriptionRenewalReminderJobHandler) {}

  async find(): Promise<Array<FoundPayload<RenewalReminderPayload>>> {
    return this.handler.isEmailEnabled() ? await this.handler.findUpcomingReminderUnits() : [];
  }
}

@Injectable()
export class RenewalReminderRunner implements JobRunner<RenewalReminderPayload> {
  constructor(private readonly handler: SubscriptionRenewalReminderJobHandler) {}

  async run({ subscriptionId, periodKey }: RenewalReminderPayload): Promise<void> {
    await this.handler.processReminder({ subscriptionId, periodKey });
  }
}

/** Tells a customer that a subscription renews soon. */
export const renewalReminderJob = defineJob<RenewalReminderPayload>({
  name: 'renewal-reminder',
  queue: 'deadlines',
  schedule: { every: '1h', setting: 'REMINDER_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: RenewalReminderFinder,
  run: RenewalReminderRunner,
  id: ({ tenantId, periodKey }) => ['renewal-reminder', tenantId, periodKey],
  timeout: '5m',
  visible: ['subscriptionId', 'periodKey'],
});
