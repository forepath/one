import { defineJob, hashForJobId, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { type VatIdValidationUnitPayload } from '../queue/vat-id-validation-enqueue.token';
import { VatIdValidationJobHandler } from '../services/vat-id-validation.job-handler';

@Injectable()
export class VatIdValidationRunner implements JobRunner<VatIdValidationUnitPayload> {
  constructor(private readonly handler: VatIdValidationJobHandler) {}

  async run({ profileId, userId, vatId }: VatIdValidationUnitPayload): Promise<void> {
    await this.handler.processUnit({ profileId, userId, vatId });
  }
}

/** Checks the VAT id of a customer with the tax authorities. */
export const vatIdValidationJob = defineJob<VatIdValidationUnitPayload>({
  name: 'vat-id-validation',
  queue: 'accounting',
  run: VatIdValidationRunner,
  id: ({ profileId, vatId }) => ['vat-id-validation', profileId, hashForJobId(vatId)],
  timeout: '5m',
  history: { completed: 'none' },
  visible: ['profileId'],
});
