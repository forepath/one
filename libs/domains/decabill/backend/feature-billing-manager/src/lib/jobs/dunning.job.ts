import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { type DunningUnitPayload } from '../dunning/dunning-enqueue.token';
import { DunningService } from '../dunning/services/dunning.service';

@Injectable()
export class DunningFinder implements JobFinder<FoundPayload<DunningUnitPayload>> {
  constructor(private readonly dunning: DunningService) {}

  async *find(): AsyncIterable<FoundPayload<DunningUnitPayload>> {
    const batchSize = parseInt(process.env.DUNNING_SCHEDULER_BATCH_SIZE ?? '100', 10);

    for (let offset = 0; ; ) {
      const ids = await this.dunning.findInvoiceIdsForSync(batchSize, offset);

      for (const invoiceId of ids) yield { invoiceId };

      offset += ids.length;

      if (ids.length < batchSize) return;
    }
  }
}

@Injectable()
export class DunningRunner implements JobRunner<DunningUnitPayload> {
  constructor(private readonly dunning: DunningService) {}

  async run({ invoiceId }: DunningUnitPayload): Promise<void> {
    await this.dunning.syncInvoice(invoiceId);
  }
}

/** Brings the dunning of an invoice up to date: cases, notices, handover and suspensions. */
export const dunningJob = defineJob<DunningUnitPayload>({
  name: 'dunning',
  queue: 'billing',
  schedule: { every: '1h', setting: 'DUNNING_SCHEDULER_INTERVAL' },
  per: 'tenant',
  find: DunningFinder,
  run: DunningRunner,
  id: ({ tenantId, invoiceId }) => ['dunning:invoice', tenantId, invoiceId],
  lock: ({ invoiceId }) => `invoice:${invoiceId}`,
  timeout: '10m',
  visible: ['invoiceId'],
});
