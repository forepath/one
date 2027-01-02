import { defineJob, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { DeploymentRunsService } from '../services/deployment-runs.service';

import { deploymentBatchSize } from './deployment-batch-size';

@Injectable()
export class DeploymentHistorySyncRunner implements JobRunner<object> {
  constructor(private readonly service: DeploymentRunsService) {}

  async run(): Promise<void> {
    await this.service.syncHistory(deploymentBatchSize());
  }
}

/** Fetches runs that were started at the provider. */
export const deploymentHistorySyncJob = defineJob({
  name: 'deployment-history-sync',
  unitName: 'deployment-history-sync.coordinator',
  queue: 'deployments',
  schedule: { every: '5m', setting: 'DEPLOYMENT_HISTORY_SYNC_INTERVAL_MS', zeroDisables: true },
  run: DeploymentHistorySyncRunner,
  lock: () => 'deployment-history-sync',
  timeout: '30m',
});
