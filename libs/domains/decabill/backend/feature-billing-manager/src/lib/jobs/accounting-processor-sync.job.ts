import { defineJob, JobEnqueuer, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { AccountingProcessorSyncService } from '../accounting/services/accounting-processor-sync.service';

import { isAccountingEnabled } from './accounting-catch-up.job';

export interface AccountingProcessorSyncPayload {
  accountId: string;
}

@Injectable()
export class AccountingProcessorSyncFinder implements JobFinder<AccountingProcessorSyncPayload> {
  constructor(private readonly sync: AccountingProcessorSyncService) {}

  async find(): Promise<AccountingProcessorSyncPayload[]> {
    return (await this.sync.findAccountIds()).map((accountId) => ({ accountId }));
  }
}

@Injectable()
export class AccountingProcessorSyncRunner implements JobRunner<AccountingProcessorSyncPayload> {
  constructor(
    private readonly sync: AccountingProcessorSyncService,
    private readonly jobs: JobEnqueuer,
  ) {}

  async run({ accountId }: AccountingProcessorSyncPayload): Promise<void> {
    const before = new Set(await this.sync.findAccountIds());

    await this.sync.syncAccountById(accountId);

    // A movement in a new currency creates an account for it, which is filled right away.
    for (const created of await this.sync.findAccountIds()) {
      if (!before.has(created)) await this.jobs.enqueue(accountingProcessorSyncJob, { accountId: created });
    }
  }
}

/** Fetches charges, fees and payouts of an account at a payment provider. */
export const accountingProcessorSyncJob = defineJob<AccountingProcessorSyncPayload>({
  name: 'accounting-processor-sync',
  queue: 'payments',
  schedule: {
    cron: '15 * * * *',
    setting: 'BILLING_ACCOUNTING_PROCESSOR_SYNC_CRON',
    tz: 'Europe/Berlin',
    enabled: isAccountingEnabled,
  },
  find: AccountingProcessorSyncFinder,
  run: AccountingProcessorSyncRunner,
  id: ({ accountId }) => ['accounting-processor-sync', accountId],
  lock: ({ accountId }) => `financial-account:${accountId}`,
  timeout: '30m',
  visible: ['accountId'],
});
