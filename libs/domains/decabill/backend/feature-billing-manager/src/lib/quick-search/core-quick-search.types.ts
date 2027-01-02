import type { QuickSearchSource, QuickSearchSourceContext } from '@forepath/decabill/backend/util-contributor-host';

import type { DocumentsRepository } from '../documents/repositories/documents.repository';
import type { BillingSearchEntityType } from '../search/billing-search.types';

import type { QuickSearchType } from './quick-search.types';

export interface CoreQuickSearchContext extends QuickSearchSourceContext {
  documents: DocumentsRepository;
}

/** Source of Decabill itself. Sources of contributors fit too. */
export interface CoreQuickSearchSource extends QuickSearchSource<QuickSearchType, CoreQuickSearchContext> {
  /** Search index of the administration's lists; it only proposes ids. */
  index?: { entityType: BillingSearchEntityType; idColumn: string; fields: string[] };
  /** The feature must be switched on for the tenant. */
  feature?: 'datev';
}
