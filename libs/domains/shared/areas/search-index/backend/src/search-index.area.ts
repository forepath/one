import { SEARCH_INDEX } from '@forepath/search-index-api';
import { defineArea, provideApi, type Registration } from '@forepath/shared/backend/util-contributors';
import { OpenSearchModule } from '@forepath/shared/backend/util-opensearch';

import { SEARCH_AREA_OPTIONS, SEARCH_NOTICES } from './constants/search-area.tokens';
import { searchIndexSyncJob } from './jobs/search-index-sync.job';
import { searchReindexJob } from './jobs/search-reindex.job';
import { SearchIndexService } from './services/search-index.service';
import type { SearchIndexAreaOptions } from './types/search-area.types';

/** The search index of an application. `search` is the key of what a product builds on top of it. */
export function createSearchIndexArea(options: SearchIndexAreaOptions): Registration {
  const { reindex } = options;

  return defineArea({
    key: 'search-index',
    imports: [OpenSearchModule],
    provides: [provideApi(SEARCH_INDEX, SearchIndexService)],
    queueJobs: reindex ? [searchIndexSyncJob, searchReindexJob] : [],
    providers: [
      { provide: SEARCH_AREA_OPTIONS, useValue: options },
      ...(reindex ? [{ provide: SEARCH_NOTICES, useClass: reindex.notices }] : []),
    ],
  });
}
