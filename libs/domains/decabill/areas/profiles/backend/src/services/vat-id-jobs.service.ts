import type { VatIdCheck, VatIdJobsApi } from '@decabill/tax-currency-api';
import { JobEnqueuer } from '@forepath/shared/backend/util-queue';
import { Injectable } from '@nestjs/common';

import { vatIdValidationJob } from '../jobs/vat-id-validation.job';

/** Lets the VAT ids of customers be checked later. */
@Injectable()
export class VatIdJobsService implements VatIdJobsApi {
  constructor(private readonly jobs: JobEnqueuer) {}

  async enqueueUnit(payload: VatIdCheck): Promise<void> {
    await this.jobs.enqueue(vatIdValidationJob, payload);
  }
}
