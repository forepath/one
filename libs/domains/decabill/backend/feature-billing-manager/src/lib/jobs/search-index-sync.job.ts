import { defineJob, type JobRunner } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { SearchReindexJobHandler, type SearchIndexSyncUnitPayload } from '../search/search-reindex.job-handler';

@Injectable()
export class SearchIndexSyncRunner implements JobRunner<SearchIndexSyncUnitPayload> {
  constructor(private readonly handler: SearchReindexJobHandler) {}

  async run(payload: SearchIndexSyncUnitPayload): Promise<void> {
    await this.handler.processSyncUnit(payload);
  }
}

/** Brings one changed record into the search. Goes ahead of a full reindex. */
export const searchIndexSyncJob = defineJob<SearchIndexSyncUnitPayload>({
  name: 'search-index-sync',
  queue: 'maintenance',
  per: 'tenant',
  run: SearchIndexSyncRunner,
  id: ({ tenantId, entityType, id, action }) => ['search-index-sync', tenantId, entityType, id, action],
  timeout: '2m',
  visible: ['entityType', 'id', 'action'],
});
