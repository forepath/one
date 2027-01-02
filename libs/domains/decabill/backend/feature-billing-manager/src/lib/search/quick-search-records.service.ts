import type {
  AddonQuickSearch,
  HostQuickSearchSource,
  QuickSearchRecordsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { AddonModuleRegistryService } from '../services/addon-module-registry.service';
import { type AddonNavigationResult, AddonNavigationService } from '../services/addon-navigation.service';

import { catalogQuickSearchSources } from './catalog/catalog.quick-search';
import { customerQuickSearchSources } from './customers/customers.quick-search';
import { datevQuickSearchSources } from './datev/datev.quick-search';
import { documentQuickSearchSources } from './documents/documents.quick-search';
import { employeeQuickSearchSources } from './employees/employees.quick-search';
import { inventoryQuickSearchSources } from './inventory/inventory.quick-search';
import { invoiceQuickSearchSources } from './invoices/invoices.quick-search';
import { offerQuickSearchSources } from './offers/offers.quick-search';
import { orderQuickSearchSources } from './orders/orders.quick-search';
import { projectQuickSearchSources } from './projects/projects.quick-search';
import { promotionQuickSearchSources } from './promotions/promotions.quick-search';
import { providerAccountQuickSearchSources } from './provider-accounts/provider-accounts.quick-search';
import { subscriptionQuickSearchSources } from './subscriptions/subscriptions.quick-search';
import { supplierQuickSearchSources } from './suppliers/suppliers.quick-search';
import { userQuickSearchSources } from './users/users.quick-search';
import { vehicleQuickSearchSources } from './vehicles/vehicles.quick-search';

/**
 * All records that the quick search finds. An area that becomes a library takes its file along. Customer sources ask the
 * database directly: they only cover the rows of one account, and the index does not know the owner of tickets,
 * milestones and shared documents.
 */
@Injectable()
export class QuickSearchRecordsService implements QuickSearchRecordsApi {
  private readonly sources: readonly HostQuickSearchSource[] = [
    ...catalogQuickSearchSources(),
    ...customerQuickSearchSources(),
    ...datevQuickSearchSources(),
    ...documentQuickSearchSources(),
    ...employeeQuickSearchSources(),
    ...inventoryQuickSearchSources(),
    ...invoiceQuickSearchSources(),
    ...offerQuickSearchSources(),
    ...orderQuickSearchSources(),
    ...projectQuickSearchSources(),
    ...promotionQuickSearchSources(),
    ...providerAccountQuickSearchSources(),
    ...subscriptionQuickSearchSources(),
    ...supplierQuickSearchSources(),
    ...userQuickSearchSources(),
    ...vehicleQuickSearchSources(),
  ];

  constructor(
    private readonly modules: AddonModuleRegistryService,
    private readonly navigation: AddonNavigationService,
  ) {}

  listSources(): readonly HostQuickSearchSource[] {
    return this.sources;
  }

  listAddonSources(): readonly AddonQuickSearch[] {
    return this.modules.list().map(({ key, quickSearch = [] }) => ({ key, sources: quickSearch }));
  }

  async listAddonPages(user: { userId: string; isAdmin: boolean }): Promise<AddonNavigationResult> {
    return await this.navigation.resolveForUser(user);
  }
}
