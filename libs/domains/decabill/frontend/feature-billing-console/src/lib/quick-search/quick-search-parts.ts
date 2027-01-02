import { accountingQuickSearch } from './accounting.quick-search';
import { accountsQuickSearch } from './accounts.quick-search';
import { catalogQuickSearch } from './catalog.quick-search';
import { customersQuickSearch } from './customers.quick-search';
import { documentsQuickSearch } from './documents.quick-search';
import { employeesQuickSearch } from './employees.quick-search';
import { inventoryQuickSearch } from './inventory.quick-search';
import { invoicesQuickSearch } from './invoices.quick-search';
import { offersQuickSearch } from './offers.quick-search';
import { projectsQuickSearch } from './projects.quick-search';
import { promotionsQuickSearch } from './promotions.quick-search';
import { providerAccountsQuickSearch } from './provider-accounts.quick-search';
import type { QuickSearchPart } from './quick-search-part.types';
import { shopQuickSearch } from './shop.quick-search';
import { subscriptionsQuickSearch } from './subscriptions.quick-search';
import { suppliersQuickSearch } from './suppliers.quick-search';
import { systemQuickSearch } from './system.quick-search';
import { vehiclesQuickSearch } from './vehicles.quick-search';

/** The quick search asks the library of an area itself once the area has one. Its file moves there. */
export const QUICK_SEARCH_PARTS: readonly QuickSearchPart[] = [
  accountingQuickSearch,
  accountsQuickSearch,
  catalogQuickSearch,
  customersQuickSearch,
  documentsQuickSearch,
  employeesQuickSearch,
  inventoryQuickSearch,
  invoicesQuickSearch,
  offersQuickSearch,
  projectsQuickSearch,
  promotionsQuickSearch,
  providerAccountsQuickSearch,
  shopQuickSearch,
  subscriptionsQuickSearch,
  suppliersQuickSearch,
  systemQuickSearch,
  vehiclesQuickSearch,
];
