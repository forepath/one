import { defineJob, type JobContext, type JobFinder, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Injectable } from '@nestjs/common';

import {
  SPOOL_JOB_BACKOFF_MS,
  SPOOL_JOB_MAX_ATTEMPTS,
  SPOOL_STALE_PROCESSING_MS,
} from '../constants/spooler.constants';
import { SpoolerService } from '../services/spooler.service';
import type { SpoolerPayload } from '../types/spooler-queue.types';

@Injectable()
export class SpoolerJob implements JobFinder<SpoolerPayload>, JobRunner<SpoolerPayload> {
  constructor(private readonly spooler: SpoolerService) {}

  /** The spooler adds lost jobs to the queue on its own, because it marks them in the database at the same time. */
  async find(): Promise<void> {
    await this.spooler.repair();
  }

  async run({ spoolJobId }: SpoolerPayload, { job, maxAttempts }: JobContext): Promise<void> {
    await this.spooler.execute(spoolJobId, { attemptsMade: job.attemptsMade, maxAttempts });
  }
}

/** Creates, sends or prints one document. Its history is kept in the spooler itself. */
export const spoolerJob = defineJob<SpoolerPayload>({
  name: 'spooler',
  queue: 'output',
  schedule: { every: '60s', setting: 'SPOOLER_COORDINATOR_INTERVAL' },
  per: 'tenant',
  find: SpoolerJob,
  findOnce: true,
  run: SpoolerJob,
  id: ({ spoolJobId }) => ['spooler', spoolJobId],
  attempts: SPOOL_JOB_MAX_ATTEMPTS,
  backoff: SPOOL_JOB_BACKOFF_MS,
  timeout: SPOOL_STALE_PROCESSING_MS,
  history: { completed: 'none', failed: 'none' },
  visible: ['spoolJobId'],
});
