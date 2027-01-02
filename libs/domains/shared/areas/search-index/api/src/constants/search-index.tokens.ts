import { areaApi, areaToken } from '@forepath/shared/shared/util-contributor-contract';

import type { SearchIndexApi, SearchSourcesApi } from '../types/search-index.types';

/** The search index of the application. */
export const SEARCH_INDEX = areaApi<SearchIndexApi>('search-index');

/** The application answers with the records that are in the index. */
export const SEARCH_SOURCES = areaToken<SearchSourcesApi>('search-index', 'sources');
