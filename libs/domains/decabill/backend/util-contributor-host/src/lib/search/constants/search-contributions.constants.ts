import { extensionPoint } from '@forepath/shared/shared/util-contributor-contract';

import type { HostQuickSearchSource } from '../quick-search.types';

/** Records of an area that the quick search finds. */
export const QUICK_SEARCH_SOURCES = extensionPoint<readonly HostQuickSearchSource[]>('search', 'quick-search-sources');
