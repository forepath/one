import { JobEnqueuer } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { backorderRetryJob } from '../jobs/backorder-retry.job';

import type { BackorderRetryEnqueuePort, BackorderRetryUnitPayload } from './backorder-retry-enqueue.token';

@Injectable()
export class BackorderRetryEnqueueAdapter implements BackorderRetryEnqueuePort {
  constructor(private readonly jobs: JobEnqueuer) {}

  async enqueueRetry(payload: BackorderRetryUnitPayload): Promise<void> {
    await this.jobs.enqueue(backorderRetryJob, payload);
  }
}
