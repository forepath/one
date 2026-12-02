import { enqueueUnitJob } from '@forepath/shared/backend';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';

import type { DunningEnqueuePort, DunningUnitPayload } from '../dunning/dunning-enqueue.token';

import { BILLING_QUEUE_NAME, DunningJobName } from './billing-queue.constants';

/** Job id namespace shared with the dunning coordinator (one waiting unit per invoice). */
export const DUNNING_UNIT_JOB_ID_NAMESPACE = 'dunning:invoice';

@Injectable()
export class DunningEnqueueAdapter implements DunningEnqueuePort {
  constructor(@InjectQueue(BILLING_QUEUE_NAME) private readonly billingQueue: Queue) {}

  async enqueueInvoice(payload: DunningUnitPayload, options: { delayMs?: number } = {}): Promise<void> {
    await enqueueUnitJob({
      queue: this.billingQueue,
      jobName: DunningJobName.UNIT,
      payload,
      jobIdNamespace: DUNNING_UNIT_JOB_ID_NAMESPACE,
      jobIdParts: [payload.tenantId, payload.invoiceId],
      ...(options.delayMs ? { opts: { delay: options.delayMs } } : {}),
    });
  }
}
