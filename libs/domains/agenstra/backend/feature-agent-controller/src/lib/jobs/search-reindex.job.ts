import { defineJob, JobEnqueuer, type JobFinder, type JobRunner } from '@forepath/shared/backend';
import { Injectable, Logger } from '@nestjs/common';

import { AgenstraNotificationPublisher } from '../notifications/agenstra-notification.publisher';
import { isAgenstraSearchEntityType } from '../search/agenstra-search-document.mapper';
import { AgenstraSearchIndexService } from '../search/agenstra-search-index.service';
import { AGENSTRA_SEARCH_ENTITY_TYPES } from '../search/agenstra-search.types';

export interface SearchReindexPayload {
  entityType: string;
  offset: number;
  limit: number;
}

@Injectable()
export class SearchReindexFinder implements JobFinder<SearchReindexPayload> {
  constructor(
    private readonly searchIndex: AgenstraSearchIndexService,
    private readonly notifications: AgenstraNotificationPublisher,
    private readonly jobs: JobEnqueuer,
  ) {}

  /** Enqueues on its own, because the start, the end and a failure are announced. */
  async find(): Promise<void> {
    if (!this.searchIndex.isEnabled()) {
      return;
    }

    const entityTypes = [...AGENSTRA_SEARCH_ENTITY_TYPES];

    this.notifications.publish('search.reindex.started', { entityTypes, startedAt: new Date().toISOString() });

    try {
      const limit = parseInt(process.env.SEARCH_REINDEX_BATCH_SIZE ?? '100', 10);

      for (const entityType of entityTypes) {
        await this.jobs.enqueue(searchReindexJob, { entityType, offset: 0, limit });
      }

      this.notifications.publish('search.reindex.completed', { entityTypes, completedAt: new Date().toISOString() });
    } catch (error) {
      this.notifications.publish('search.reindex.failed', {
        error: (error as Error).message,
        failedAt: new Date().toISOString(),
      });
      throw error;
    }
  }
}

@Injectable()
export class SearchReindexRunner implements JobRunner<SearchReindexPayload> {
  private readonly logger = new Logger(SearchReindexRunner.name);

  constructor(
    private readonly searchIndex: AgenstraSearchIndexService,
    private readonly notifications: AgenstraNotificationPublisher,
    private readonly jobs: JobEnqueuer,
  ) {}

  async run({ entityType, offset, limit }: SearchReindexPayload): Promise<void> {
    if (!isAgenstraSearchEntityType(entityType)) {
      this.logger.warn(`Unknown search entity type for reindex: ${entityType}`);

      return;
    }

    try {
      if ((await this.searchIndex.reindexBatch(entityType, offset, limit)).hasMore) {
        await this.jobs.enqueue(searchReindexJob, { entityType, offset: offset + limit, limit });
      }
    } catch (error) {
      this.notifications.publish('search.reindex.failed', {
        entityType,
        offset,
        error: (error as Error).message,
        failedAt: new Date().toISOString(),
      });
      throw error;
    }
  }
}

/** Writes all records of one kind into the search again, one page per job. */
export const searchReindexJob = defineJob<SearchReindexPayload>({
  name: 'search-reindex',
  queue: 'maintenance',
  schedule: { every: '15m', setting: 'SEARCH_REINDEX_INTERVAL', zeroDisables: true },
  find: SearchReindexFinder,
  run: SearchReindexRunner,
  id: ({ entityType, offset }) => ['search-reindex', entityType, offset],
  timeout: '15m',
  priority: 10,
  visible: ['entityType', 'offset'],
});
