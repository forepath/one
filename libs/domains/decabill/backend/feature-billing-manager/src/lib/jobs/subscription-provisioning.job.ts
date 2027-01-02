import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { SubscriptionProvisioningJobHandler } from '../services/subscription-provisioning.job-handler';

export interface SubscriptionProvisioningPayload {
  tenantId: string;
  subscriptionItemId: string;
}

@Injectable()
export class SubscriptionProvisioningFinder implements JobFinder<FoundPayload<SubscriptionProvisioningPayload>> {
  constructor(private readonly handler: SubscriptionProvisioningJobHandler) {}

  async find(): Promise<Array<FoundPayload<SubscriptionProvisioningPayload>>> {
    return (await this.handler.findPendingProvisioningItemIds()).map((subscriptionItemId) => ({ subscriptionItemId }));
  }
}

@Injectable()
export class SubscriptionProvisioningRunner implements JobRunner<SubscriptionProvisioningPayload> {
  constructor(private readonly handler: SubscriptionProvisioningJobHandler) {}

  async run({ subscriptionItemId }: SubscriptionProvisioningPayload): Promise<void> {
    await this.handler.processItemProvisioning(subscriptionItemId);
  }
}

/** Creates the server of an ordered service. Waits up to a minute for its address. */
export const subscriptionProvisioningJob = defineJob<SubscriptionProvisioningPayload>({
  name: 'subscription-provisioning',
  queue: 'services',
  schedule: { every: '30s', setting: 'PROVISIONING_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: SubscriptionProvisioningFinder,
  run: SubscriptionProvisioningRunner,
  id: ({ tenantId, subscriptionItemId }) => ['provisioning:subscription-item', tenantId, subscriptionItemId],
  lock: ({ subscriptionItemId }) => `subscription-item:${subscriptionItemId}`,
  timeout: '30m',
  freshSettings: true,
  visible: ['subscriptionItemId'],
});
