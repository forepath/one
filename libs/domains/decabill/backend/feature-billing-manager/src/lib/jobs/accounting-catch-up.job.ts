import { defineJob, enabledBySetting, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { AccountingCatchUpService } from '../accounting/services/accounting-catch-up.service';

export const isAccountingEnabled = enabledBySetting('BILLING_ACCOUNTING_ENABLED', false);

@Injectable()
export class AccountingCatchUpRunner implements JobRunner<object> {
  constructor(private readonly catchUp: AccountingCatchUpService) {}

  async run(): Promise<void> {
    await this.catchUp.run();
  }
}

/** Posts documents that are missing in the ledger. One job, because all tenants share the books. */
export const accountingCatchUpJob = defineJob({
  name: 'accounting-catch-up',
  unitName: 'accounting-catch-up.coordinator',
  queue: 'accounting',
  schedule: { every: '15m', setting: 'BILLING_ACCOUNTING_CATCH_UP_INTERVAL_MS', enabled: isAccountingEnabled },
  run: AccountingCatchUpRunner,
  lock: () => 'accounting-catch-up',
  timeout: '60m',
});
