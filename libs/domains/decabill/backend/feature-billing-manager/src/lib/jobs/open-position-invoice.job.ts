import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { OpenPositionInvoiceJobHandler } from '../services/open-position-invoice.job-handler';

export interface OpenPositionInvoicePayload {
  tenantId: string;
  userId: string;
  triggeredBy?: string;
  scope?: 'all' | 'user';
  requestId?: string;
}

@Injectable()
export class OpenPositionInvoiceFinder implements JobFinder<FoundPayload<OpenPositionInvoicePayload>> {
  constructor(private readonly handler: OpenPositionInvoiceJobHandler) {}

  async find(): Promise<Array<FoundPayload<OpenPositionInvoicePayload>>> {
    return (await this.handler.findUserIdsForTodayBillingDay()).map((userId) => ({ userId }));
  }
}

@Injectable()
export class OpenPositionInvoiceRunner implements JobRunner<OpenPositionInvoicePayload> {
  constructor(private readonly handler: OpenPositionInvoiceJobHandler) {}

  async run({ userId, triggeredBy, scope, requestId }: OpenPositionInvoicePayload): Promise<void> {
    await this.handler.processUserOpenPositions(userId, { triggeredBy, scope, requestId });
  }
}

/** Invoices the open positions of a customer on their billing day. */
export const openPositionInvoiceJob = defineJob<OpenPositionInvoicePayload>({
  name: 'open-position-invoice',
  queue: 'billing',
  schedule: { every: '24h', setting: 'OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: OpenPositionInvoiceFinder,
  run: OpenPositionInvoiceRunner,
  id: ({ tenantId, userId }) => ['open-position-invoice:user', tenantId, userId],
  lock: ({ userId }) => `customer-invoicing:${userId}`,
  timeout: '10m',
  visible: ['userId'],
});
