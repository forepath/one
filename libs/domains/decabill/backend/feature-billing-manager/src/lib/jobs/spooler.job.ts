import { defineJob, type JobContext, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { type SpoolerUnitPayload } from '../spooler/spooler-enqueue.token';
import { SPOOL_JOB_MAX_ATTEMPTS, SPOOL_JOB_BACKOFF_MS, SPOOL_STALE_PROCESSING_MS } from '../spooler/spooler.constants';
import { SpoolerService } from '../spooler/spooler.service';

@Injectable()
export class SpoolerFinder implements JobFinder<object> {
  constructor(private readonly spooler: SpoolerService) {}

  /** The spooler enqueues lost jobs on its own, because it marks them in the database at the same time. */
  async find(): Promise<void> {
    await this.spooler.coordinate();
  }
}

@Injectable()
export class SpoolerRunner implements JobRunner<SpoolerUnitPayload> {
  constructor(private readonly spooler: SpoolerService) {}

  async run({ spoolJobId }: SpoolerUnitPayload, { job, maxAttempts }: JobContext): Promise<void> {
    await this.spooler.process(spoolJobId, { attemptsMade: job.attemptsMade, maxAttempts });
  }
}

/** Creates, sends or prints one document. Its history is kept in the spooler itself. */
export const spoolerJob = defineJob<SpoolerUnitPayload>({
  name: 'spooler',
  queue: 'output',
  schedule: { every: '60s', setting: 'SPOOLER_COORDINATOR_INTERVAL' },
  per: 'tenant',
  find: SpoolerFinder as never,
  findOnce: true,
  run: SpoolerRunner,
  id: ({ spoolJobId }) => ['spooler', spoolJobId],
  attempts: SPOOL_JOB_MAX_ATTEMPTS,
  backoff: SPOOL_JOB_BACKOFF_MS,
  timeout: SPOOL_STALE_PROCESSING_MS,
  history: { completed: 'none', failed: 'none' },
  visible: ['spoolJobId'],
});
