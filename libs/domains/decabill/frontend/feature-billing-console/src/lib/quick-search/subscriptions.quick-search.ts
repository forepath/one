import { list, openInArea, page } from './quick-search-links.utils';
import type { QuickSearchPart } from './quick-search-part.types';

const openOrders = list('/orders/subscriptions', 'sub-q');
const openSubscriptions = list('/administration/subscriptions', 'sub-q');

export const subscriptionsQuickSearch: QuickSearchPart = {
  kinds: () => ({
    services: {
      label: $localize`:@@featureOverview-tabServices:Services`,
      icon: 'hdd-network',
      link: openInArea({
        customer: (record) =>
          record.section === 'detail' && record.parentId
            ? page('/subscriptions', record.parentId, 'services', record.id)
            : openOrders(record),
        admin: (record) =>
          record.section === 'detail' && record.parentId
            ? page('/administration/subscriptions', record.parentId, 'services', record.id)
            : openSubscriptions(record),
      }),
    },
    subscriptions: {
      label: $localize`:@@featureContainer-adminSubscriptions:Subscriptions`,
      icon: 'collection',
      link: openInArea({ customer: openOrders, admin: openSubscriptions }),
    },
    backorders: {
      label: $localize`:@@featureContainer-adminBackorders:Backorders`,
      icon: 'box-seam',
      link: openInArea({
        customer: () => page('/orders/backorders'),
        admin: list('/administration/backorders', 'bo-q'),
      }),
    },
  }),
  pageTexts: () => ({
    '/orders': { keywords: $localize`:@@featureQuickSearch-kwOrders:order, buy, book, new service, plan, contract` },
    '/orders/backorders': { label: $localize`:@@featureSubscriptions-mobilePanelBackorders:Backorders` },
    '/administration/subscriptions': {
      keywords: $localize`:@@featureQuickSearch-kwSubscriptions:service, server, contract, cancel`,
    },
  }),
};
