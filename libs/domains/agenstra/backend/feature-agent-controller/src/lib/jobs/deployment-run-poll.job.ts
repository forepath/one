import { defineJob, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { DeploymentRunsService } from '../services/deployment-runs.service';

import { deploymentBatchSize } from './deployment-batch-size';

@Injectable()
export class DeploymentRunPollRunner implements JobRunner<object> {
  constructor(private readonly service: DeploymentRunsService) {}

  async run(): Promise<void> {
    await this.service.pollActiveRuns(deploymentBatchSize());
  }
}

/** Asks the providers how far the running deployments are. */
export const deploymentRunPollJob = defineJob({
  name: 'deployment-run-poll',
  unitName: 'deployment-run-poll.coordinator',
  queue: 'deployments',
  schedule: { every: '30s', setting: 'DEPLOYMENT_RUN_POLL_INTERVAL_MS', zeroDisables: true },
  run: DeploymentRunPollRunner,
  lock: () => 'deployment-run-poll',
  timeout: '10m',
});
