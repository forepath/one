import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { OfferInvoiceReleaseJobHandler } from '../offers/services/offer-invoice-release.job-handler';

export interface OfferInvoiceReleasePayload {
  tenantId: string;
  invoiceId: string;
}

@Injectable()
export class OfferInvoiceReleaseFinder implements JobFinder<FoundPayload<OfferInvoiceReleasePayload>> {
  constructor(private readonly handler: OfferInvoiceReleaseJobHandler) {}

  async find(): Promise<Array<FoundPayload<OfferInvoiceReleasePayload>>> {
    return (await this.handler.findDueInvoiceIds()).map((invoiceId) => ({ invoiceId }));
  }
}

@Injectable()
export class OfferInvoiceReleaseRunner implements JobRunner<OfferInvoiceReleasePayload> {
  constructor(private readonly handler: OfferInvoiceReleaseJobHandler) {}

  async run({ invoiceId }: OfferInvoiceReleasePayload): Promise<void> {
    await this.handler.processInvoice(invoiceId);
  }
}

/** Issues the held invoice of an accepted offer on its date. */
export const offerInvoiceReleaseJob = defineJob<OfferInvoiceReleasePayload>({
  name: 'offer-invoice-release',
  queue: 'billing',
  schedule: { every: '5m', setting: 'OFFER_INVOICE_RELEASE_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: OfferInvoiceReleaseFinder,
  run: OfferInvoiceReleaseRunner,
  id: ({ tenantId, invoiceId }) => ['offer-invoice-release:invoice', tenantId, invoiceId],
  lock: ({ invoiceId }) => `invoice:${invoiceId}`,
  timeout: '10m',
  visible: ['invoiceId'],
});
