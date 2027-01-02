import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import {
  defineJob,
  type FoundPayload,
  JobEnqueuer,
  type JobFinder,
  type JobRunner,
} from '@forepath/shared/backend/util-queue';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { SEARCH_NOTICES } from '../constants/search-area.tokens';
import { SearchIndexService } from '../services/search-index.service';
import type { SearchNotices, SearchReindexPayload } from '../types/search-area.types';

@Injectable()
export class SearchReindexJob
  implements JobFinder<FoundPayload<SearchReindexPayload>>, JobRunner<SearchReindexPayload>
{
  private readonly logger = new Logger(SearchReindexJob.name);

  constructor(
    private readonly index: SearchIndexService,
    private readonly jobs: JobEnqueuer,
    @Inject(SEARCH_NOTICES) private readonly notices: SearchNotices,
  ) {}

  /** Enqueues on its own, because the start, the end and a failure are announced. */
  async find(): Promise<void> {
    const tenantId = getTenantIdOrDefault();

    try {
      const entityTypes = this.index.listEntityTypes();

      this.notices.reindexStarted(tenantId, entityTypes);

      for (const entityType of entityTypes) {
        await this.jobs.enqueue(searchReindexJob, { tenantId, entityType, offset: 0 });
      }

      this.notices.reindexCompleted(tenantId, entityTypes);
    } catch (error) {
      this.notices.reindexFailed(tenantId, (error as Error).message);
      throw error;
    }
  }

  async run({ tenantId, entityType, offset = 0, limit }: SearchReindexPayload): Promise<void> {
    const { processed, hasMore } = await this.index.reindexPage(entityType, offset, limit);

    this.logger.debug(`Reindexed ${processed} ${entityType} docs for tenant ${tenantId} at offset ${offset}`);

    if (hasMore) await this.jobs.enqueue(searchReindexJob, { tenantId, entityType, offset: offset + processed });
  }
}

/** Writes all records of one kind into the search again, one page per job. */
export const searchReindexJob = defineJob<SearchReindexPayload>({
  name: 'search-reindex',
  queue: 'maintenance',
  schedule: { every: '15m', setting: 'SEARCH_REINDEX_INTERVAL' },
  per: 'tenant',
  find: SearchReindexJob,
  run: SearchReindexJob,
  id: ({ tenantId, entityType, offset }) => ['search-reindex', tenantId, entityType, offset ?? 0],
  timeout: '15m',
  priority: 10,
  visible: ['entityType', 'offset'],
});
