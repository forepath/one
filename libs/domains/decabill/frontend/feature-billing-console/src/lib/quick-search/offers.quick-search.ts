import { list, openInArea, textOf } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

export const offersQuickSearch: QuickSearchPart = {
  kinds: () => ({
    offers: {
      label: $localize`:@@featureContainer-offers:Offers`,
      icon: 'file-earmark-text',
      link: openInArea({
        customer: (record) =>
          record.section === 'history'
            ? { commands: ['/offers'], queryParams: { tab: 'history', 'hist-q': textOf(record) } }
            : { commands: ['/offers'], queryParams: { tab: 'open', 'pend-q': textOf(record) } },
        admin: list('/administration/offers', 'off-q'),
      }),
    },
  }),
  pageTexts: () => ({
    '/offers': { keywords: $localize`:@@featureQuickSearch-kwOffers:quote, proposal, estimate` },
    '/administration/offers': { keywords: $localize`:@@featureQuickSearch-kwOffers:quote, proposal, estimate` },
  }),
};
