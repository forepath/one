import { JobEnqueuer } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { adminBillNowJob } from '../jobs/admin-bill-now.job';

import type { AdminBillNowEnqueuePort } from './admin-bill-now-enqueue.token';
import type { AdminBillNowCoordinatorPayload } from './admin-bill-now.payload';

@Injectable()
export class AdminBillNowEnqueueAdapter implements AdminBillNowEnqueuePort {
  constructor(private readonly jobs: JobEnqueuer) {}

  async enqueueCoordinator(payload: AdminBillNowCoordinatorPayload): Promise<void> {
    await this.jobs.start(adminBillNowJob, payload, ['admin-bill-now-request', payload.requestId]);
  }
}
