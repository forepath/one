import {
  ALERT_DELIVERY_CONCURRENCY,
  ALERT_DELIVERY_QUEUE_NAME,
  AlertDeliveryBusyError,
  type AlertDeliveryJobPayload,
  AlertDeliveryService,
} from '@forepath/decabill/backend';
import { runWithTenantId } from '@forepath/shared/backend';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { DelayedError, type Job } from 'bullmq';

import { resolveBillingJobTenantId } from '../resolve-billing-job-tenant-id';

const MIN_WAIT_MS = 5_000;
const MAX_WAIT_MS = 30_000;

/** Alert messages to channels. Separate from the billing worker: receivers belong to customers and may never answer. */
@Processor(ALERT_DELIVERY_QUEUE_NAME, { concurrency: ALERT_DELIVERY_CONCURRENCY })
export class AlertDeliveryProcessor extends WorkerHost {
  constructor(private readonly deliveries: AlertDeliveryService) {
    super();
  }

  async process(job: Job<AlertDeliveryJobPayload>, token?: string): Promise<void> {
    const { deliveryId, shareOf, message } = job.data;
    const tenantId = resolveBillingJobTenantId(job.data, { jobName: job.name, jobId: String(job.id) });

    try {
      await runWithTenantId(tenantId, () => this.deliveries.deliver(deliveryId, shareOf, message));
    } catch (error) {
      if (!(error instanceof AlertDeliveryBusyError)) throw error;

      // Not an attempt: the message waits until the customer's other requests are done.
      const waits = job.data.waits ?? 0;

      await job.updateData({ ...job.data, waits: waits + 1 });
      await job.moveToDelayed(Date.now() + waitMs(waits), token);
      throw new DelayedError();
    }
  }
}

/** Between 5 seconds and a limit that grows to 30; spread, so that waiting messages do not all return at once. */
export function waitMs(waits: number): number {
  const longest = Math.min(MIN_WAIT_MS * 2 ** Math.min(waits + 1, 10), MAX_WAIT_MS);

  return Math.round(MIN_WAIT_MS + Math.random() * (longest - MIN_WAIT_MS));
}
