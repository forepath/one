export interface SpirdeNavItem {
  label: string;
  routerLink: string;
}

export const CLOUD_NAV_ITEMS: readonly SpirdeNavItem[] = [
  { label: $localize`:@@featureSpirde-nav-cloud:Cloud builder`, routerLink: '/cloud' },
  { label: $localize`:@@featureSpirde-nav-features:Managed features`, routerLink: '/features' },
  { label: $localize`:@@featureSpirde-nav-apps:Applications`, routerLink: '/apps' },
  { label: $localize`:@@featureSpirde-nav-domains:Domains`, routerLink: '/domains' },
  { label: $localize`:@@featureSpirde-nav-locations:Technology and locations`, routerLink: '/locations' },
  { label: $localize`:@@featureSpirde-nav-providers:Supported providers`, routerLink: '/providers' },
  { label: $localize`:@@featureSpirde-nav-data-centers:Data center standards`, routerLink: '/data-centers' },
];

export const COMPARE_NAV_ITEMS: readonly SpirdeNavItem[] = [
  { label: $localize`:@@featureSpirde-nav-msp:What is an MSP?`, routerLink: '/what-is-an-msp' },
  { label: $localize`:@@featureSpirde-nav-vs-in-house:In-house operations`, routerLink: '/compare/in-house' },
  { label: $localize`:@@featureSpirde-nav-vs-traditional:Traditional MSP`, routerLink: '/compare/traditional-msp' },
  { label: $localize`:@@featureSpirde-nav-vs-unmanaged:Unmanaged servers`, routerLink: '/compare/unmanaged-servers' },
  { label: $localize`:@@featureSpirde-nav-vs-hyperscaler:Hyperscaler services`, routerLink: '/compare/hyperscaler' },
];
