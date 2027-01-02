import { defineJob, type FoundPayload, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import {
  ContributorCollectJobHandler,
  type ContributorCollectJobPayload,
  isContributorCollectEnabled,
} from '../services/contributor-collect.job-handler';

@Injectable()
export class ContributorCollectFinder implements JobFinder<FoundPayload<ContributorCollectJobPayload>> {
  constructor(private readonly handler: ContributorCollectJobHandler) {}

  async find(): Promise<Array<FoundPayload<ContributorCollectJobPayload>>> {
    return isContributorCollectEnabled() ? this.handler.owners() : [];
  }
}

@Injectable()
export class ContributorCollectRunner implements JobRunner<ContributorCollectJobPayload> {
  constructor(private readonly handler: ContributorCollectJobHandler) {}

  async run({ tenantId, source, sourceKey }: ContributorCollectJobPayload): Promise<void> {
    await this.handler.process(tenantId, { source, sourceKey });
  }
}

/** The due jobs of one contributor for a tenant. A contributor that waits for a server does not hold up the others. */
export const contributorCollectJob = defineJob<ContributorCollectJobPayload>({
  name: 'contributor-collect',
  queue: 'contributors',
  schedule: { every: '30s', setting: 'BILLING_CONTRIBUTOR_COLLECT_INTERVAL', enabled: isContributorCollectEnabled },
  per: 'tenant',
  find: ContributorCollectFinder,
  run: ContributorCollectRunner,
  id: ({ tenantId, source, sourceKey }) => ['contributor-collect', tenantId, source, sourceKey],
  timeout: '2h',
  visible: ['source', 'sourceKey'],
});
