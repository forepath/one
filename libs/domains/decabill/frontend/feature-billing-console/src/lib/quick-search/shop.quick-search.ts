import { list, openInArea, page } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

export const shopQuickSearch: QuickSearchPart = {
  kinds: () => ({
    'article-orders': {
      label: $localize`:@@featureContainer-adminArticleOrders:Goods`,
      icon: 'bag-check',
      link: openInArea({
        customer: list('/orders/articles', 'ao-q'),
        admin: list('/administration/article-orders', 'ord-q'),
      }),
    },
    shipments: {
      label: $localize`:@@featureContainer-adminShipments:Shipments`,
      icon: 'truck',
      link: openInArea({
        customer: () => page('/orders/shipments'),
        admin: list('/administration/shipments', 'ashp-q'),
      }),
    },
  }),
  pageTexts: () => ({
    '/orders/articles': { label: $localize`:@@featureShop-tabArticleOrders:Goods` },
    '/orders/shipments': {
      label: $localize`:@@featureShipments-tabShipments:Shipments`,
      keywords: $localize`:@@featureQuickSearch-kwShipments:parcel, tracking, delivery, shipping`,
    },
    '/orders/checkout': { keywords: $localize`:@@featureQuickSearch-kwCheckout:cart, basket, place order` },
    '/administration/article-orders': { keywords: $localize`:@@featureQuickSearch-kwGoods:order, article, shop` },
    '/administration/shipments': {
      keywords: $localize`:@@featureQuickSearch-kwShipments:parcel, tracking, delivery, shipping`,
    },
  }),
};
