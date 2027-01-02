import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { InvoiceOverdueJobHandler } from '../services/invoice-overdue.job-handler';

export interface InvoiceOverduePayload {
  tenantId: string;
  invoiceRefId: string;
}

@Injectable()
export class InvoiceOverdueFinder implements JobFinder<FoundPayload<InvoiceOverduePayload>> {
  constructor(private readonly handler: InvoiceOverdueJobHandler) {}

  async *find(): AsyncIterable<FoundPayload<InvoiceOverduePayload>> {
    await this.handler.markOverdueSupplierInvoices();

    for (let offset = 0; ; ) {
      const ids = await this.handler.findInvoiceIdsPage(offset);

      for (const invoiceRefId of ids) yield { invoiceRefId };

      offset += ids.length;

      if (ids.length === 0 || ids.length < this.handler.batchSizeLimit) return;
    }
  }
}

@Injectable()
export class InvoiceOverdueRunner implements JobRunner<InvoiceOverduePayload> {
  constructor(private readonly handler: InvoiceOverdueJobHandler) {}

  async run({ invoiceRefId }: InvoiceOverduePayload): Promise<void> {
    await this.handler.markOverdueIfNeeded(invoiceRefId);
  }
}

/** Marks an unpaid invoice as overdue. */
export const invoiceOverdueJob = defineJob<InvoiceOverduePayload>({
  name: 'invoice-overdue',
  queue: 'billing',
  schedule: { every: '24h', setting: 'INVOICE_OVERDUE_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: InvoiceOverdueFinder,
  run: InvoiceOverdueRunner,
  id: ({ tenantId, invoiceRefId }) => ['invoice-overdue:ref', tenantId, invoiceRefId],
  lock: ({ invoiceRefId }) => `invoice:${invoiceRefId}`,
  timeout: '5m',
  visible: ['invoiceRefId'],
});
