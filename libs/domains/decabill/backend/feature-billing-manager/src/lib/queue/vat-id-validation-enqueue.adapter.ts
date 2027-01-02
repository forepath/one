import type { VatIdCheck, VatIdJobsApi } from '@decabill/tax-currency-api';
import { JobEnqueuer } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { vatIdValidationJob } from '../jobs/vat-id-validation.job';

@Injectable()
export class VatIdValidationEnqueueAdapter implements VatIdJobsApi {
  constructor(private readonly jobs: JobEnqueuer) {}

  async enqueueUnit(payload: VatIdCheck): Promise<void> {
    await this.jobs.enqueue(vatIdValidationJob, payload);
  }
}
