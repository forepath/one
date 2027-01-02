import { defineJob, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { SEARCH_NOTICES } from '../constants/search-area.tokens';
import { SearchIndexService } from '../services/search-index.service';
import type { SearchNotices, SearchSyncPayload } from '../types/search-area.types';

@Injectable()
export class SearchIndexSyncJob implements JobRunner<SearchSyncPayload> {
  private readonly logger = new Logger(SearchIndexSyncJob.name);

  constructor(
    private readonly index: SearchIndexService,
    @Inject(SEARCH_NOTICES) private readonly notices: SearchNotices,
  ) {}

  async run(payload: SearchSyncPayload): Promise<void> {
    try {
      await this.syncDocument(payload);
    } catch (error) {
      this.notices.documentSyncFailed(payload, (error as Error).message);
      throw error;
    }
  }

  private async syncDocument({ tenantId, entityType, id, action, document }: SearchSyncPayload): Promise<void> {
    if (action === 'delete') return await this.index.delete(entityType, id);

    if (typeof document?.['id'] !== 'string') {
      this.logger.warn(`search-index-sync.unit missing document for ${entityType}/${id}`);

      return;
    }

    await this.index.upsert(entityType, { ...document, id, tenantId, entityType } as { id: string });
  }
}

/** Brings one changed record into the search. Goes ahead of a full reindex. */
export const searchIndexSyncJob = defineJob<SearchSyncPayload>({
  name: 'search-index-sync',
  queue: 'maintenance',
  per: 'tenant',
  run: SearchIndexSyncJob,
  id: ({ tenantId, entityType, id, action }) => ['search-index-sync', tenantId, entityType, id, action],
  timeout: '2m',
  visible: ['entityType', 'id', 'action'],
});
