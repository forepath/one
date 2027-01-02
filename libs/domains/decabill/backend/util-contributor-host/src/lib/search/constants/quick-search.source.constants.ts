import { companyOrPerson } from '../quick-search-names.utils';
import type { QuickSearchSource } from '../quick-search.types';

/** Part of the console a hit belongs to: the caller's own records or the administration. */
export const QUICK_SEARCH_AREAS = ['customer', 'admin'] as const;

/** Name of the customer in administration hits; needs the join of `ownedBy`. */
export const CUSTOMER_NAME = companyOrPerson('customer');

export const SHOWS_CUSTOMER: Pick<QuickSearchSource, 'related'> = {
  related: { scope: 'customer_profile:admin', fields: ['subtitle'] },
};
