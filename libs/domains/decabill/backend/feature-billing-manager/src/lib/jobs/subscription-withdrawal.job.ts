import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { SubscriptionWithdrawalJobHandler } from '../services/subscription-withdrawal.job-handler';

export interface SubscriptionWithdrawalPayload {
  tenantId: string;
  subscriptionId: string;
}

@Injectable()
export class SubscriptionWithdrawalFinder implements JobFinder<FoundPayload<SubscriptionWithdrawalPayload>> {
  constructor(private readonly handler: SubscriptionWithdrawalJobHandler) {}

  async find(): Promise<Array<FoundPayload<SubscriptionWithdrawalPayload>>> {
    return (await this.handler.findPendingWithdrawalIds()).map((subscriptionId) => ({ subscriptionId }));
  }
}

@Injectable()
export class SubscriptionWithdrawalRunner implements JobRunner<SubscriptionWithdrawalPayload> {
  constructor(private readonly handler: SubscriptionWithdrawalJobHandler) {}

  async run({ subscriptionId }: SubscriptionWithdrawalPayload): Promise<void> {
    await this.handler.processSubscriptionWithdrawal(subscriptionId);
  }
}

/** Reverses a subscription the customer withdrew from. */
export const subscriptionWithdrawalJob = defineJob<SubscriptionWithdrawalPayload>({
  name: 'subscription-withdrawal',
  queue: 'services',
  schedule: { every: '60s', setting: 'WITHDRAWAL_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: SubscriptionWithdrawalFinder,
  run: SubscriptionWithdrawalRunner,
  id: ({ tenantId, subscriptionId }) => ['withdrawal:subscription', tenantId, subscriptionId],
  lock: ({ subscriptionId }) => `subscription:${subscriptionId}`,
  timeout: '30m',
  freshSettings: true,
  visible: ['subscriptionId'],
});
