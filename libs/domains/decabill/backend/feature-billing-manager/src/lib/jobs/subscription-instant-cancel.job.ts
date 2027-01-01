import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { SubscriptionInstantCancelJobHandler } from '../services/subscription-instant-cancel.job-handler';

export interface SubscriptionInstantCancelPayload {
  tenantId: string;
  subscriptionId: string;
}

@Injectable()
export class SubscriptionInstantCancelFinder implements JobFinder<FoundPayload<SubscriptionInstantCancelPayload>> {
  constructor(private readonly handler: SubscriptionInstantCancelJobHandler) {}

  async find(): Promise<Array<FoundPayload<SubscriptionInstantCancelPayload>>> {
    return (await this.handler.findPendingInstantCancelIds()).map((subscriptionId) => ({ subscriptionId }));
  }
}

@Injectable()
export class SubscriptionInstantCancelRunner implements JobRunner<SubscriptionInstantCancelPayload> {
  constructor(private readonly handler: SubscriptionInstantCancelJobHandler) {}

  async run({ subscriptionId }: SubscriptionInstantCancelPayload): Promise<void> {
    await this.handler.processSubscriptionInstantCancel(subscriptionId);
  }
}

/** Ends a subscription that was cancelled at once. */
export const subscriptionInstantCancelJob = defineJob<SubscriptionInstantCancelPayload>({
  name: 'subscription-instant-cancel',
  queue: 'services',
  schedule: { every: '60s', setting: 'INSTANT_CANCEL_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: SubscriptionInstantCancelFinder,
  run: SubscriptionInstantCancelRunner,
  id: ({ tenantId, subscriptionId }) => ['instant-cancel:subscription', tenantId, subscriptionId],
  lock: ({ subscriptionId }) => `subscription:${subscriptionId}`,
  timeout: '30m',
  freshSettings: true,
  visible: ['subscriptionId'],
});
