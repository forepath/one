import {
  defineJob,
  type FoundPayload,
  getTenantIdOrDefault,
  JobEnqueuer,
  type JobFinder,
  type JobRunner,
} from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { SearchReindexJobHandler, type SearchReindexUnitPayload } from '../search/search-reindex.job-handler';

@Injectable()
export class SearchReindexFinder implements JobFinder<FoundPayload<SearchReindexUnitPayload>> {
  constructor(
    private readonly handler: SearchReindexJobHandler,
    private readonly jobs: JobEnqueuer,
  ) {}

  /** Enqueues on its own, because the start, the end and a failure are announced. */
  async find(): Promise<void> {
    const tenantId = getTenantIdOrDefault();

    try {
      const entityTypes = this.handler.listEntityTypes();

      this.handler.publishReindexStarted(tenantId);

      for (const entityType of entityTypes) {
        await this.jobs.enqueue(searchReindexJob, { tenantId, entityType, offset: 0 });
      }

      this.handler.publishReindexCompleted(tenantId, entityTypes.length);
    } catch (error) {
      this.handler.publishReindexFailed(tenantId, (error as Error).message);
      throw error;
    }
  }
}

@Injectable()
export class SearchReindexRunner implements JobRunner<SearchReindexUnitPayload> {
  constructor(
    private readonly handler: SearchReindexJobHandler,
    private readonly jobs: JobEnqueuer,
  ) {}

  async run(payload: SearchReindexUnitPayload): Promise<void> {
    const { hasMore, nextOffset } = await this.handler.processReindexUnit(payload);

    if (hasMore) {
      const { tenantId, entityType } = payload;

      await this.jobs.enqueue(searchReindexJob, { tenantId, entityType, offset: nextOffset });
    }
  }
}

/** Writes all records of one kind into the search again, one page per job. */
export const searchReindexJob = defineJob<SearchReindexUnitPayload>({
  name: 'search-reindex',
  queue: 'maintenance',
  schedule: { every: '15m', setting: 'SEARCH_REINDEX_INTERVAL' },
  per: 'tenant',
  find: SearchReindexFinder,
  run: SearchReindexRunner,
  id: ({ tenantId, entityType, offset }) => ['search-reindex', tenantId, entityType, offset ?? 0],
  timeout: '15m',
  priority: 10,
  visible: ['entityType', 'offset'],
});
