import { openInArea, page, textOf } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

export const suppliersQuickSearch: QuickSearchPart = {
  kinds: () => ({
    'supplier-profiles': {
      label: $localize`:@@featureContainer-adminSupplierProfiles:Suppliers`,
      icon: 'shop',
      link: openInArea({ admin: ({ id }) => page('/administration/supplier-profiles', id) }),
    },
    'supplier-invoices': {
      label: $localize`:@@featureQuickSearch-supplierInvoices:Supplier invoices`,
      icon: 'receipt-cutoff',
      link: openInArea({
        admin: (record) => ({
          commands: ['/administration/billing'],
          queryParams: { perspective: 'supplier', 'sinv-q': textOf(record) },
        }),
      }),
    },
  }),
  pageTexts: () => ({
    '/administration/supplier-profiles': {
      keywords: $localize`:@@featureQuickSearch-kwSuppliers:vendor, creditor, purchase`,
    },
  }),
};
