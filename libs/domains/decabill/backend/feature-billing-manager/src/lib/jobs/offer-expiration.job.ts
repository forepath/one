import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { OfferExpirationJobHandler } from '../offers/services/offer-expiration.job-handler';

export interface OfferExpirationPayload {
  tenantId: string;
  offerId: string;
}

@Injectable()
export class OfferExpirationFinder implements JobFinder<FoundPayload<OfferExpirationPayload>> {
  constructor(private readonly handler: OfferExpirationJobHandler) {}

  async find(): Promise<Array<FoundPayload<OfferExpirationPayload>>> {
    return (await this.handler.findExpiredOfferIds()).map((offerId) => ({ offerId }));
  }
}

@Injectable()
export class OfferExpirationRunner implements JobRunner<OfferExpirationPayload> {
  constructor(private readonly handler: OfferExpirationJobHandler) {}

  async run({ offerId }: OfferExpirationPayload): Promise<void> {
    await this.handler.expireOffer(offerId);
  }
}

/** Closes an offer that was not accepted in time. */
export const offerExpirationJob = defineJob<OfferExpirationPayload>({
  name: 'offer-expiration',
  queue: 'deadlines',
  schedule: { every: '1h', setting: 'OFFER_EXPIRATION_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: OfferExpirationFinder,
  run: OfferExpirationRunner,
  id: ({ tenantId, offerId }) => ['offer-expiration:offer', tenantId, offerId],
  lock: ({ offerId }) => `offer:${offerId}`,
  timeout: '5m',
  visible: ['offerId'],
});
