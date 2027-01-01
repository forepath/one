import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { SubscriptionConfigChangeJobHandler } from '../services/subscription-config-change.job-handler';

export interface SubscriptionConfigChangePayload {
  tenantId: string;
  configChangeId: string;
}

@Injectable()
export class SubscriptionConfigChangeFinder implements JobFinder<FoundPayload<SubscriptionConfigChangePayload>> {
  constructor(private readonly handler: SubscriptionConfigChangeJobHandler) {}

  async find(): Promise<Array<FoundPayload<SubscriptionConfigChangePayload>>> {
    await this.handler.reclaimStuckProcessing();

    return (await this.handler.findPendingConfigChangeIds()).map((configChangeId) => ({ configChangeId }));
  }
}

@Injectable()
export class SubscriptionConfigChangeRunner implements JobRunner<SubscriptionConfigChangePayload> {
  constructor(private readonly handler: SubscriptionConfigChangeJobHandler) {}

  async run({ configChangeId }: SubscriptionConfigChangePayload): Promise<void> {
    await this.handler.processConfigChange(configChangeId);
  }
}

/** Applies an ordered change to a running service, such as a larger server. */
export const subscriptionConfigChangeJob = defineJob<SubscriptionConfigChangePayload>({
  name: 'subscription-config-change',
  queue: 'services',
  schedule: { every: '30s', setting: 'CONFIG_CHANGE_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: SubscriptionConfigChangeFinder,
  run: SubscriptionConfigChangeRunner,
  id: ({ tenantId, configChangeId }) => ['config-change:subscription', tenantId, configChangeId],
  lock: ({ configChangeId }) => `subscription-config-change:${configChangeId}`,
  timeout: '30m',
  freshSettings: true,
  visible: ['configChangeId'],
});
