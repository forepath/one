import { list, openInArea } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

export const promotionsQuickSearch: QuickSearchPart = {
  kinds: () => ({
    promotions: {
      label: $localize`:@@featureContainer-promotions:Promotions`,
      icon: 'tag',
      link: openInArea({ admin: list('/administration/promotions', 'q') }),
    },
  }),
  pageTexts: () => ({
    '/promotions': { keywords: $localize`:@@featureQuickSearch-kwPromotions:voucher, coupon, discount, code` },
    '/administration/promotions': {
      keywords: $localize`:@@featureQuickSearch-kwPromotions:voucher, coupon, discount, code`,
    },
  }),
};
