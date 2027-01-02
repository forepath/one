import files from '@decabill/files';
import search, { SEARCH_INDEX_MAPPINGS, SearchNoticesService } from '@decabill/search';
import signing from '@decabill/signing';
import taxCurrency from '@decabill/tax-currency';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { createSearchIndexArea } from '@forepath/search-index';
import type { Registration } from '@forepath/shared/backend/util-contributors';

/** Business areas of Decabill that are libraries of their own. The others are still part of the feature library. */
export const AREAS: readonly Registration[] = [
  files,
  createSearchIndexArea({
    mappings: SEARCH_INDEX_MAPPINGS,
    tenantId: getRequiredTenantId,
    reindex: { notices: SearchNoticesService },
  }),
  search,
  signing,
  taxCurrency,
];
