import { defineJob, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { CostCenterAllocationService } from '../cost-centers/services/cost-center-allocation.service';
import { CostCenterLedgerService } from '../cost-centers/services/cost-center-ledger.service';

export interface CostCenterAllocationPayload {
  tenantId: string;
}

@Injectable()
export class CostCenterAllocationRunner implements JobRunner<CostCenterAllocationPayload> {
  constructor(
    private readonly ledger: CostCenterLedgerService,
    private readonly allocation: CostCenterAllocationService,
  ) {}

  async run({ tenantId }: CostCenterAllocationPayload): Promise<void> {
    await this.ledger.catchUp(tenantId);
    await this.allocation.autoRun(tenantId);
  }
}

/** Distributes the costs of the previous month. Runs on the 5th, which leaves time for late supplier invoices. */
export const costCenterAllocationJob = defineJob<CostCenterAllocationPayload>({
  name: 'cost-center-allocation',
  queue: 'accounting',
  schedule: {
    cron: '30 3 5 * *',
    setting: 'BILLING_COST_CENTER_ALLOCATION_CRON',
    tz: 'Europe/Berlin',
    tzSetting: 'BILLING_ACCOUNTING_TIMEZONE',
  },
  per: 'tenant',
  run: CostCenterAllocationRunner,
  id: ({ tenantId }) => ['cost-center-allocation', tenantId],
  lock: ({ tenantId }) => `cost-centers:${tenantId}`,
  timeout: '60m',
});
