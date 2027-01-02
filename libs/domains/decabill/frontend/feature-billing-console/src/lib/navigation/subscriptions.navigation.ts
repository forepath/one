import type { NavigationPart } from '@forepath/decabill/frontend/util-contributor-host';

export const subscriptionsNavigation = (): NavigationPart => ({
  customer: [
    {
      position: 20,
      item: {
        routerLink: ['/orders'],
        activePaths: ['/orders'],
        icon: 'bi-bag',
        navKey: 'orders',
        title: $localize`:@@featureContainer-ordersTitle:Orders`,
        label: $localize`:@@featureContainer-orders:Orders`,
      },
    },
  ],
  admin: [
    {
      group: 'sales',
      position: 20,
      item: {
        routerLink: ['/administration/subscriptions'],
        activePaths: ['/administration/subscriptions'],
        icon: 'bi-collection',
        title: $localize`:@@featureContainer-adminSubscriptionsTitle:Subscriptions`,
        label: $localize`:@@featureContainer-adminSubscriptions:Subscriptions`,
      },
    },
    {
      group: 'sales',
      position: 30,
      item: {
        routerLink: ['/administration/article-orders'],
        activePaths: ['/administration/article-orders'],
        icon: 'bi-bag-check',
        title: $localize`:@@featureContainer-adminArticleOrdersTitle:Goods`,
        label: $localize`:@@featureContainer-adminArticleOrders:Goods`,
      },
    },
    {
      group: 'sales',
      position: 40,
      item: {
        routerLink: ['/administration/backorders'],
        activePaths: ['/administration/backorders'],
        icon: 'bi-box-seam',
        title: $localize`:@@featureContainer-adminBackordersTitle:Backorders`,
        label: $localize`:@@featureContainer-adminBackorders:Backorders`,
      },
    },
  ],
});
