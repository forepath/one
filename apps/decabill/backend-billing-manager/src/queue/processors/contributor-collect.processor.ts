import {
  CONTRIBUTOR_COLLECT_CONCURRENCY,
  CONTRIBUTOR_COLLECT_QUEUE_NAME,
  ContributorCollectJobHandler,
  type ContributorCollectJobPayload,
} from '@forepath/decabill/backend';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job } from 'bullmq';

import { resolveBillingJobTenantId } from '../resolve-billing-job-tenant-id';

/** Jobs of add-ons and other contributors. Separate from the billing worker: customers' servers may never answer. */
@Processor(CONTRIBUTOR_COLLECT_QUEUE_NAME, { concurrency: CONTRIBUTOR_COLLECT_CONCURRENCY })
export class ContributorCollectProcessor extends WorkerHost {
  constructor(private readonly handler: ContributorCollectJobHandler) {
    super();
  }

  async process(job: Job<ContributorCollectJobPayload>): Promise<void> {
    const { source, sourceKey } = job.data;
    const tenantId = resolveBillingJobTenantId(job.data, { jobName: job.name, jobId: String(job.id) });

    await this.handler.process(tenantId, { source, sourceKey });
  }
}
