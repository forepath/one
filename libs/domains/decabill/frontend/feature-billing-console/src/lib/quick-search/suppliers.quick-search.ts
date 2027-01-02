import { openInArea, textOf } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

export const suppliersQuickSearch: QuickSearchPart = {
  kinds: () => ({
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
};
