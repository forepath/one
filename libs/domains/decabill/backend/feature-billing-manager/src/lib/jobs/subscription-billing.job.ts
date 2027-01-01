import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { SubscriptionBillingJobHandler } from '../services/subscription-billing.job-handler';

export interface SubscriptionBillingPayload {
  tenantId: string;
  subscriptionId: string;
}

@Injectable()
export class SubscriptionBillingFinder implements JobFinder<FoundPayload<SubscriptionBillingPayload>> {
  constructor(private readonly handler: SubscriptionBillingJobHandler) {}

  async find(): Promise<Array<FoundPayload<SubscriptionBillingPayload>>> {
    return (await this.handler.findDueSubscriptionIds()).map((subscriptionId) => ({ subscriptionId }));
  }
}

@Injectable()
export class SubscriptionBillingRunner implements JobRunner<SubscriptionBillingPayload> {
  constructor(private readonly handler: SubscriptionBillingJobHandler) {}

  async run({ subscriptionId }: SubscriptionBillingPayload): Promise<void> {
    await this.handler.processSubscription(subscriptionId);
  }
}

/** Charges a subscription whose next period begins. */
export const subscriptionBillingJob = defineJob<SubscriptionBillingPayload>({
  name: 'subscription-billing',
  queue: 'billing',
  schedule: { every: '60s', setting: 'BILLING_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: SubscriptionBillingFinder,
  run: SubscriptionBillingRunner,
  id: ({ tenantId, subscriptionId }) => ['billing:subscription', tenantId, subscriptionId],
  lock: ({ subscriptionId }) => `subscription:${subscriptionId}`,
  timeout: '10m',
  visible: ['subscriptionId'],
});
