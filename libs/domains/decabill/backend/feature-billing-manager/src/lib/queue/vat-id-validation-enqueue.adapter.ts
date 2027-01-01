import { JobEnqueuer } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { vatIdValidationJob } from '../jobs/vat-id-validation.job';

import type { VatIdValidationEnqueuePort, VatIdValidationUnitPayload } from './vat-id-validation-enqueue.token';

@Injectable()
export class VatIdValidationEnqueueAdapter implements VatIdValidationEnqueuePort {
  constructor(private readonly jobs: JobEnqueuer) {}

  async enqueueUnit(payload: VatIdValidationUnitPayload): Promise<void> {
    await this.jobs.enqueue(vatIdValidationJob, payload);
  }
}
