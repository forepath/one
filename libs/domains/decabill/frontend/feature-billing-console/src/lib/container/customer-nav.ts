import type { ContributorNavItem } from '../contributors/contributor-ui.types';

/** Fixed pages of the customer sidebar, in order (also searched by the quick search). Call after the locale is loaded. */
export function customerNavItems(): ContributorNavItem[] {
  return [
    {
      routerLink: ['/dashboard'],
      activePaths: ['/dashboard'],
      icon: 'bi-speedometer2',
      navKey: 'dashboard',
      title: $localize`:@@featureContainer-overviewTitle:Dashboard`,
      label: $localize`:@@featureContainer-overview:Dashboard`,
    },
    {
      routerLink: ['/orders'],
      activePaths: ['/orders'],
      icon: 'bi-bag',
      navKey: 'orders',
      title: $localize`:@@featureContainer-ordersTitle:Orders`,
      label: $localize`:@@featureContainer-orders:Orders`,
    },
    {
      routerLink: ['/promotions'],
      activePaths: ['/promotions'],
      icon: 'bi-tag',
      navKey: 'promotions',
      title: $localize`:@@featureContainer-promotionsTitle:Promotions`,
      label: $localize`:@@featureContainer-promotions:Promotions`,
    },
    {
      routerLink: ['/offers'],
      activePaths: ['/offers'],
      icon: 'bi-file-earmark-text',
      navKey: 'offers',
      title: $localize`:@@featureContainer-offersTitle:Offers`,
      label: $localize`:@@featureContainer-offers:Offers`,
    },
    {
      routerLink: ['/invoices'],
      activePaths: ['/invoices'],
      icon: 'bi-receipt',
      navKey: 'invoices',
      title: $localize`:@@featureContainer-invoicesTitle:Invoices`,
      label: $localize`:@@featureContainer-invoices:Billing`,
    },
    {
      routerLink: ['/documents'],
      activePaths: ['/documents'],
      icon: 'bi-file-earmark-check',
      navKey: 'documents',
      title: $localize`:@@featureContainer-documentsTitle:Documents`,
      label: $localize`:@@featureContainer-documents:Documents`,
    },
    {
      routerLink: ['/projects'],
      activePaths: ['/projects'],
      icon: 'bi-kanban',
      navKey: 'projects',
      title: $localize`:@@featureContainer-projectsTitle:Projects`,
      label: $localize`:@@featureContainer-projects:Projects`,
    },
  ];
}
