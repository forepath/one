import { defineJob, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { ServerTeardownService, type DueServerTeardown } from '../services/server-teardown.service';

@Injectable()
export class ServerTeardownRetryFinder implements JobFinder<DueServerTeardown> {
  constructor(private readonly teardown: ServerTeardownService) {}

  find(): Promise<DueServerTeardown[]> {
    return this.teardown.findDue();
  }
}

@Injectable()
export class ServerTeardownRetryRunner implements JobRunner<DueServerTeardown> {
  constructor(private readonly teardown: ServerTeardownService) {}

  async run(due: DueServerTeardown): Promise<void> {
    await this.teardown.retry(due);
  }
}

/** Deletes the server of an ended service whose deletion failed before. The waiting time is kept per server. */
export const serverTeardownRetryJob = defineJob<DueServerTeardown>({
  name: 'server-teardown-retry',
  queue: 'services',
  schedule: { every: '60s', setting: 'SERVER_TEARDOWN_RETRY_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: ServerTeardownRetryFinder,
  findOnce: true,
  run: ServerTeardownRetryRunner,
  id: ({ tenantId, itemId }) => ['server-teardown-retry', tenantId, itemId],
  lock: ({ itemId }) => `subscription-item:${itemId}`,
  timeout: '15m',
  freshSettings: true,
  visible: ['itemId', 'subscriptionId'],
});
