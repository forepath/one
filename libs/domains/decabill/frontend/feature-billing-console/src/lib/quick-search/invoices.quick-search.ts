import { openInArea, textOf } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

export const invoicesQuickSearch: QuickSearchPart = {
  kinds: () => ({
    invoices: {
      label: $localize`:@@featureContainer-invoicesTitle:Invoices`,
      icon: 'receipt',
      link: openInArea({
        customer: (record) =>
          record.section === 'history'
            ? { commands: ['/invoices'], queryParams: { tab: 'history', 'hist-q': textOf(record) } }
            : { commands: ['/invoices'], queryParams: { tab: 'open', 'open-q': textOf(record) } },
        admin: (record) => ({
          commands: ['/administration/billing'],
          queryParams: { perspective: 'customer', 'inv-q': textOf(record) },
        }),
      }),
    },
  }),
  pageTexts: () => ({
    '/invoices': {
      keywords: $localize`:@@featureQuickSearch-kwInvoices:invoice, bill, pay, payment, credit note, direct debit`,
    },
    '/administration/billing': {
      keywords: $localize`:@@featureQuickSearch-kwAdminBilling:invoice, credit note, supplier invoice, payment, revenue`,
    },
    '/administration/dunning': {
      keywords: $localize`:@@featureQuickSearch-kwDunning:reminder, overdue, debt collection, late payment`,
    },
    '/administration/dunning/cases': { label: $localize`:@@featureQuickSearch-dunningCases:Dunning cases` },
    '/administration/dunning/collection': { label: $localize`:@@featureAdminDunning-tabCollection:Collection` },
    '/administration/dunning/levels': { label: $localize`:@@featureQuickSearch-dunningLevels:Dunning levels` },
  }),
  // The routes only have them as a parameter.
  parameterPages: [
    '/administration/dunning/cases',
    '/administration/dunning/collection',
    '/administration/dunning/levels',
  ],
};
