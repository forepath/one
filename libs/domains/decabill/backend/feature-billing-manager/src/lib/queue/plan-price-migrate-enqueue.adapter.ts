import { JobEnqueuer } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { planPriceMigrateJob } from '../jobs/plan-price-migrate.job';

import type { PlanPriceMigrateEnqueuePort } from './plan-price-migrate-enqueue.token';
import type { PlanPriceMigrateUnitPayload } from './plan-price-migrate.payload';

@Injectable()
export class PlanPriceMigrateEnqueueAdapter implements PlanPriceMigrateEnqueuePort {
  constructor(private readonly jobs: JobEnqueuer) {}

  async enqueueUnit(payload: PlanPriceMigrateUnitPayload): Promise<void> {
    await this.jobs.enqueue(planPriceMigrateJob, payload);
  }
}
