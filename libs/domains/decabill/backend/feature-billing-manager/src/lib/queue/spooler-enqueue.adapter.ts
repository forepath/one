import { JobEnqueuer } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { spoolerJob } from '../jobs/spooler.job';
import type { SpoolerEnqueuePort, SpoolerUnitPayload } from '../spooler/spooler-enqueue.token';

@Injectable()
export class SpoolerEnqueueAdapter implements SpoolerEnqueuePort {
  constructor(private readonly jobs: JobEnqueuer) {}

  async enqueueUnit(payload: SpoolerUnitPayload): Promise<void> {
    await this.jobs.enqueue(spoolerJob, payload);
  }
}
