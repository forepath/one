import { enqueueUnitJob } from '@forepath/shared/backend';
import { InjectQueue } from '@nestjs/bullmq';
import { Injectable } from '@nestjs/common';
import { Queue } from 'bullmq';

import type { BackorderRetryEnqueuePort, BackorderRetryUnitPayload } from './backorder-retry-enqueue.token';
import { BackorderRetryJobName, BILLING_QUEUE_NAME } from './billing-queue.constants';

/** Job id namespace shared with the backorder retry coordinator (one waiting unit per backorder). */
export const BACKORDER_RETRY_UNIT_JOB_ID_NAMESPACE = 'backorder-retry';

@Injectable()
export class BackorderRetryEnqueueAdapter implements BackorderRetryEnqueuePort {
  constructor(@InjectQueue(BILLING_QUEUE_NAME) private readonly billingQueue: Queue) {}

  async enqueueRetry(payload: BackorderRetryUnitPayload): Promise<void> {
    await enqueueUnitJob({
      queue: this.billingQueue,
      jobName: BackorderRetryJobName.UNIT,
      payload,
      jobIdNamespace: BACKORDER_RETRY_UNIT_JOB_ID_NAMESPACE,
      jobIdParts: [payload.tenantId, payload.backorderId],
    });
  }
}
