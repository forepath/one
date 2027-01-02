import type { SearchSourcesApi } from '@forepath/search-index-api';
import { extensionPoint } from '@forepath/shared/shared/util-contributor-contract';

/** Records of an area that are in the search index. */
export const SEARCH_INDEX_SOURCES = extensionPoint<SearchSourcesApi>('search', 'index-sources');
