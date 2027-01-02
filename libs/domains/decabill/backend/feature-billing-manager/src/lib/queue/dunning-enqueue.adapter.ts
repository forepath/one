import { JobEnqueuer } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import type { DunningEnqueuePort, DunningUnitPayload } from '../dunning/dunning-enqueue.token';
import { dunningJob } from '../jobs/dunning.job';

@Injectable()
export class DunningEnqueueAdapter implements DunningEnqueuePort {
  constructor(private readonly jobs: JobEnqueuer) {}

  async enqueueInvoice(payload: DunningUnitPayload, { delayMs }: { delayMs?: number } = {}): Promise<void> {
    await this.jobs.enqueue(dunningJob, payload, { delayMs });
  }
}
