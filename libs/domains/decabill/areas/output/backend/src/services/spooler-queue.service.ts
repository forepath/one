import { JobEnqueuer } from '@forepath/shared/backend/util-queue';
import { Injectable } from '@nestjs/common';

import { spoolerJob } from '../jobs/spooler.job';
import type { SpoolerPayload, SpoolerQueue } from '../types/spooler-queue.types';

@Injectable()
export class SpoolerQueueService implements SpoolerQueue {
  constructor(private readonly jobs: JobEnqueuer) {}

  async enqueue(payload: SpoolerPayload): Promise<void> {
    await this.jobs.enqueue(spoolerJob, payload);
  }
}
