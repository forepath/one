import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { InvoiceAutoPaymentJobHandler } from '../services/invoice-auto-payment.job-handler';

export interface InvoiceAutoPaymentPayload {
  tenantId: string;
  invoiceRefId: string;
}

@Injectable()
export class InvoiceAutoPaymentFinder implements JobFinder<FoundPayload<InvoiceAutoPaymentPayload>> {
  constructor(private readonly handler: InvoiceAutoPaymentJobHandler) {}

  async *find(): AsyncIterable<FoundPayload<InvoiceAutoPaymentPayload>> {
    for (let offset = 0; ; ) {
      const ids = await this.handler.findInvoiceIdsPage(offset);

      for (const invoiceRefId of ids) yield { invoiceRefId };

      offset += ids.length;

      if (ids.length === 0 || ids.length < this.handler.batchSizeLimit) return;
    }
  }
}

@Injectable()
export class InvoiceAutoPaymentRunner implements JobRunner<InvoiceAutoPaymentPayload> {
  constructor(private readonly handler: InvoiceAutoPaymentJobHandler) {}

  async run({ invoiceRefId }: InvoiceAutoPaymentPayload): Promise<void> {
    await this.handler.attemptAutoPayment(invoiceRefId);
  }
}

/** Charges the stored payment method of a customer for an invoice. */
export const invoiceAutoPaymentJob = defineJob<InvoiceAutoPaymentPayload>({
  name: 'invoice-auto-payment',
  queue: 'payments',
  schedule: { every: '60s', setting: 'INVOICE_AUTO_PAYMENT_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: InvoiceAutoPaymentFinder,
  run: InvoiceAutoPaymentRunner,
  id: ({ tenantId, invoiceRefId }) => ['invoice-auto-payment:ref', tenantId, invoiceRefId],
  lock: ({ invoiceRefId }) => `invoice:${invoiceRefId}`,
  timeout: '5m',
  visible: ['invoiceRefId'],
});
