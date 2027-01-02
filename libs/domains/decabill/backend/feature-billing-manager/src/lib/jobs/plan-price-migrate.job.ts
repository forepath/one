import { defineJob, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { type PlanPriceMigrateUnitPayload } from '../queue/plan-price-migrate.payload';
import { PriceRecalcJobHandler } from '../services/price-recalc.job-handler';

@Injectable()
export class PlanPriceMigrateRunner implements JobRunner<PlanPriceMigrateUnitPayload> {
  constructor(private readonly priceRecalc: PriceRecalcJobHandler) {}

  async run(payload: PlanPriceMigrateUnitPayload): Promise<void> {
    await this.priceRecalc.processPlanCommercialMigrate(payload);
  }
}

/** Moves the subscriptions of a plan to its changed price. */
export const planPriceMigrateJob = defineJob<PlanPriceMigrateUnitPayload>({
  name: 'plan-price-migrate',
  queue: 'billing',
  run: PlanPriceMigrateRunner,
  per: 'tenant',
  id: ({ changeId }) => ['plan-price-migrate', changeId],
  lock: ({ tenantId }) => `plan-prices:${tenantId}`,
  timeout: '1h',
  visible: ['planId', 'changeId', 'runDate'],
});
