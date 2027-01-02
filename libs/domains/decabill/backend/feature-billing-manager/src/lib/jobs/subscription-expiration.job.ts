import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { SubscriptionExpirationJobHandler } from '../services/subscription-expiration.job-handler';

export interface SubscriptionExpirationPayload {
  tenantId: string;
  subscriptionId: string;
}

@Injectable()
export class SubscriptionExpirationFinder implements JobFinder<FoundPayload<SubscriptionExpirationPayload>> {
  constructor(private readonly handler: SubscriptionExpirationJobHandler) {}

  async find(): Promise<Array<FoundPayload<SubscriptionExpirationPayload>>> {
    return (await this.handler.findExpiredSubscriptionIds()).map((subscriptionId) => ({ subscriptionId }));
  }
}

@Injectable()
export class SubscriptionExpirationRunner implements JobRunner<SubscriptionExpirationPayload> {
  constructor(private readonly handler: SubscriptionExpirationJobHandler) {}

  async run({ subscriptionId }: SubscriptionExpirationPayload): Promise<void> {
    await this.handler.processSubscriptionCancellation(subscriptionId);
  }
}

/** Ends a subscription whose term is over, together with its servers. */
export const subscriptionExpirationJob = defineJob<SubscriptionExpirationPayload>({
  name: 'subscription-expiration',
  queue: 'services',
  schedule: { every: '60s', setting: 'EXPIRATION_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: SubscriptionExpirationFinder,
  run: SubscriptionExpirationRunner,
  id: ({ tenantId, subscriptionId }) => ['expiration:subscription', tenantId, subscriptionId],
  lock: ({ subscriptionId }) => `subscription:${subscriptionId}`,
  timeout: '30m',
  freshSettings: true,
  visible: ['subscriptionId'],
});
