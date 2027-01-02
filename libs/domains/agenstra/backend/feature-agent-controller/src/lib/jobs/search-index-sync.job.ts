import { AGENSTRA_EVENTS, type AgenstraEventsApi } from '@agenstra/notifications-api';
import { defineJob, type JobRunner } from '@forepath/shared/backend';
import { Inject, Injectable } from '@nestjs/common';

import { AgenstraSearchIndexService } from '../search/agenstra-search-index.service';

export interface SearchIndexSyncPayload {
  entityType: string;
  id: string;
  action: 'upsert' | 'delete';
  document?: Record<string, unknown>;
}

@Injectable()
export class SearchIndexSyncRunner implements JobRunner<SearchIndexSyncPayload> {
  constructor(
    private readonly searchIndex: AgenstraSearchIndexService,
    @Inject(AGENSTRA_EVENTS) private readonly notifications: AgenstraEventsApi,
  ) {}

  async run({ entityType, id, action, document }: SearchIndexSyncPayload): Promise<void> {
    if (!this.searchIndex.knowsEntityType(entityType)) {
      return;
    }

    try {
      if (action === 'delete') {
        await this.searchIndex.delete(entityType, id);

        return;
      }

      if (!document) {
        throw new Error('Missing document for search index upsert sync');
      }

      await this.searchIndex.upsert(entityType, { ...document, id, entityType });
    } catch (error) {
      this.notifications.publish('search.document.sync_failed', {
        data: {
          entityType,
          id,
          action,
          error: (error as Error).message,
          failedAt: new Date().toISOString(),
        },
      });
      throw error;
    }
  }
}

/** Brings one changed record into the search. Goes ahead of a full reindex. */
export const searchIndexSyncJob = defineJob<SearchIndexSyncPayload>({
  name: 'search-index-sync',
  queue: 'maintenance',
  run: SearchIndexSyncRunner,
  id: ({ entityType, id, action }) => ['search-index-sync', entityType, id, action],
  timeout: '2m',
  visible: ['entityType', 'id', 'action'],
});
