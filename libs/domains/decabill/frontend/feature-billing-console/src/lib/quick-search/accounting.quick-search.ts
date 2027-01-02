import { list, openInArea } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

export const accountingQuickSearch: QuickSearchPart = {
  kinds: () => ({
    'datev-exports': {
      label: $localize`:@@featureContainer-adminDatevExports:DATEV`,
      icon: 'file-earmark-spreadsheet',
      link: openInArea({ admin: list('/administration/datev-exports', 'q') }),
    },
  }),
  pageTexts: () => ({
    '/administration/accounting': {
      keywords: $localize`:@@featureQuickSearch-kwAccounting:bookkeeping, ledger, balance sheet, profit and loss`,
    },
    '/administration/accounting/banking': {
      keywords: $localize`:@@featureQuickSearch-kwBanking:bank account, transactions, statement import, reconciliation`,
    },
    '/administration/cost-centers': {
      keywords: $localize`:@@featureQuickSearch-kwCostCenters:controlling, budget, allocation`,
    },
    '/administration/exchange-rates': { keywords: $localize`:@@featureQuickSearch-kwExchangeRates:currency, ECB, FX` },
    '/administration/datev-exports': {
      keywords: $localize`:@@featureQuickSearch-kwDatev:tax advisor, bookkeeping export`,
    },
  }),
};
