import { defineJob, type JobContext, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import {
  AlertDeliveryBusyError,
  type AlertDeliveryJobPayload,
  AlertDeliveryService,
  alertDeliveryTarget,
} from '../services/alert-delivery.service';

const MIN_WAIT_MS = 5_000;
const MAX_WAIT_MS = 30_000;

@Injectable()
export class AlertDeliveryRunner implements JobRunner<AlertDeliveryJobPayload> {
  constructor(private readonly deliveries: AlertDeliveryService) {}

  async run(payload: AlertDeliveryJobPayload, { job, postpone }: JobContext): Promise<void> {
    try {
      await this.deliveries.deliver(payload.deliveryId, payload.shareOf, payload.message);
    } catch (error) {
      if (!(error instanceof AlertDeliveryBusyError)) throw error;

      // Not an attempt: the message waits until the customer's other requests are done.
      const waits = payload.waits ?? 0;

      await job.updateData({ ...payload, waits: waits + 1 });
      await postpone(waitMs(waits));
    }
  }
}

/** Sends one message of an alert to one channel. */
export const alertDeliveryJob = defineJob<AlertDeliveryJobPayload>({
  ...alertDeliveryTarget,
  per: 'tenant',
  run: AlertDeliveryRunner,
  timeout: '2m',
  visible: ['deliveryId'],
});

/** Between 5 seconds and a limit that grows to 30; spread, so that waiting messages do not all return at once. */
export function waitMs(waits: number): number {
  const longest = Math.min(MIN_WAIT_MS * 2 ** Math.min(waits + 1, 10), MAX_WAIT_MS);

  return Math.round(MIN_WAIT_MS + Math.random() * (longest - MIN_WAIT_MS));
}
