import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { BackorderRetryJobHandler } from '../services/backorder-retry.job-handler';

export interface BackorderRetryPayload {
  tenantId: string;
  backorderId: string;
}

@Injectable()
export class BackorderRetryFinder implements JobFinder<FoundPayload<BackorderRetryPayload>> {
  constructor(private readonly handler: BackorderRetryJobHandler) {}

  async find(): Promise<Array<FoundPayload<BackorderRetryPayload>>> {
    return (await this.handler.findPendingBackorderIds()).map((backorderId) => ({ backorderId }));
  }
}

@Injectable()
export class BackorderRetryRunner implements JobRunner<BackorderRetryPayload> {
  constructor(private readonly handler: BackorderRetryJobHandler) {}

  async run({ backorderId }: BackorderRetryPayload): Promise<void> {
    await this.handler.retryBackorder(backorderId);
  }
}

/** Tries again to create a service that was out of stock. */
export const backorderRetryJob = defineJob<BackorderRetryPayload>({
  name: 'backorder-retry',
  queue: 'services',
  schedule: { every: '60s', setting: 'BACKORDER_RETRY_INTERVAL_MS' },
  per: 'tenant',
  find: BackorderRetryFinder,
  run: BackorderRetryRunner,
  id: ({ tenantId, backorderId }) => ['backorder-retry', tenantId, backorderId],
  lock: ({ backorderId }) => `backorder:${backorderId}`,
  timeout: '30m',
  freshSettings: true,
  visible: ['backorderId'],
});
