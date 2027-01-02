import { defineJob, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { CostCenterLedgerService } from '../cost-centers/services/cost-center-ledger.service';
import { ProjectCostValuationService } from '../projects/services/project-cost-valuation.service';

export interface CostCenterCatchUpPayload {
  tenantId: string;
}

@Injectable()
export class CostCenterCatchUpRunner implements JobRunner<CostCenterCatchUpPayload> {
  constructor(
    private readonly ledger: CostCenterLedgerService,
    private readonly projectCosts: ProjectCostValuationService,
  ) {}

  async run({ tenantId }: CostCenterCatchUpPayload): Promise<void> {
    await this.ledger.catchUp(tenantId);
    // Calculated employee costs of project hours and trips (never booked into the ledger).
    await this.projectCosts.valuePending({ tenantId });
  }
}

/** Assigns documents of a tenant that are missing in its cost centers. */
export const costCenterCatchUpJob = defineJob<CostCenterCatchUpPayload>({
  name: 'cost-center-catch-up',
  queue: 'accounting',
  schedule: { every: '5m', setting: 'BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS' },
  per: 'tenant',
  run: CostCenterCatchUpRunner,
  id: ({ tenantId }) => ['cost-center-catch-up', tenantId],
  lock: ({ tenantId }) => `cost-centers:${tenantId}`,
  timeout: '60m',
});
