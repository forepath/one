import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { OfferFulfillmentJobHandler } from '../offers/services/offer-fulfillment.job-handler';

export interface OfferFulfillmentPayload {
  tenantId: string;
  offerId: string;
  lineItemId: string;
}

@Injectable()
export class OfferFulfillmentFinder implements JobFinder<FoundPayload<OfferFulfillmentPayload>> {
  constructor(private readonly handler: OfferFulfillmentJobHandler) {}

  find(): Promise<Array<FoundPayload<OfferFulfillmentPayload>>> {
    return this.handler.findDueLineIds();
  }
}

@Injectable()
export class OfferFulfillmentRunner implements JobRunner<OfferFulfillmentPayload> {
  constructor(private readonly handler: OfferFulfillmentJobHandler) {}

  async run({ offerId, lineItemId }: OfferFulfillmentPayload): Promise<void> {
    await this.handler.processLine(offerId, lineItemId);
  }
}

/** Delivers a line of an accepted offer on its date. */
export const offerFulfillmentJob = defineJob<OfferFulfillmentPayload>({
  name: 'offer-fulfillment',
  queue: 'services',
  schedule: { every: '60s', setting: 'OFFER_FULFILLMENT_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: OfferFulfillmentFinder,
  run: OfferFulfillmentRunner,
  id: ({ tenantId, offerId, lineItemId }) => ['offer-fulfillment:line', tenantId, offerId, lineItemId],
  lock: ({ offerId }) => `offer:${offerId}`,
  timeout: '30m',
  visible: ['offerId', 'lineItemId'],
});
