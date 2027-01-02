import type { VatIdCheck } from '@decabill/tax-currency-api';
import { defineJob, hashForJobId, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Injectable } from '@nestjs/common';

import { VatIdValidationJobHandlerService } from '../services/vat-id-validation-job-handler.service';

/** The queue adds the tenant. */
type VatIdUnit = VatIdCheck & { tenantId?: string };

@Injectable()
export class VatIdValidationRunner implements JobRunner<VatIdUnit> {
  constructor(private readonly handler: VatIdValidationJobHandlerService) {}

  async run({ profileId, userId, vatId }: VatIdUnit): Promise<void> {
    await this.handler.validateVatId({ profileId, userId, vatId });
  }
}

/** Checks the VAT id of a customer with the tax authorities. */
export const vatIdValidationJob = defineJob<VatIdUnit>({
  name: 'vat-id-validation',
  queue: 'accounting',
  run: VatIdValidationRunner,
  id: ({ profileId, vatId }) => ['vat-id-validation', profileId, hashForJobId(vatId)],
  timeout: '5m',
  history: { completed: 'none' },
  visible: ['profileId'],
});
