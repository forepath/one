import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { SubscriptionItemUpdateJobHandler } from '../services/subscription-item-update.job-handler';

export interface SubscriptionItemUpdatePayload {
  tenantId: string;
  subscriptionItemId: string;
}

@Injectable()
export class SubscriptionItemUpdateFinder implements JobFinder<FoundPayload<SubscriptionItemUpdatePayload>> {
  constructor(private readonly handler: SubscriptionItemUpdateJobHandler) {}

  async find(): Promise<Array<FoundPayload<SubscriptionItemUpdatePayload>>> {
    return (await this.handler.findProvisionedItemIds()).map((subscriptionItemId) => ({ subscriptionItemId }));
  }
}

@Injectable()
export class SubscriptionItemUpdateRunner implements JobRunner<SubscriptionItemUpdatePayload> {
  constructor(private readonly handler: SubscriptionItemUpdateJobHandler) {}

  async run({ subscriptionItemId }: SubscriptionItemUpdatePayload): Promise<void> {
    await this.handler.updateItem(subscriptionItemId);
  }
}

/** Updates the software of a running service. */
export const subscriptionItemUpdateJob = defineJob<SubscriptionItemUpdatePayload>({
  name: 'subscription-item-update',
  queue: 'services',
  schedule: { every: '24h', setting: 'SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: SubscriptionItemUpdateFinder,
  run: SubscriptionItemUpdateRunner,
  id: ({ tenantId, subscriptionItemId }) => ['subscription-item-update', tenantId, subscriptionItemId],
  lock: ({ subscriptionItemId }) => `subscription-item:${subscriptionItemId}`,
  timeout: '60m',
  visible: ['subscriptionItemId'],
});
