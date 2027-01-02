import { defineJob, type JobContext, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Injectable } from '@nestjs/common';

import { alertDeliveryTarget } from '../constants/alert-delivery.constants';
import { AlertDeliveryService } from '../services/alert-delivery.service';
import type { AlertDeliveryJobPayload } from '../types/alert-delivery.types';
import { AlertDeliveryBusyError } from '../utils/alert-delivery-busy-error.utils';
import { alertDeliveryWaitMs } from '../utils/alert-delivery-wait.utils';

/** Sends one message, or puts it back while the customer has enough running. */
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
      await postpone(alertDeliveryWaitMs(waits));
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
