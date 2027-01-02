import { buildPageTitle } from '@forepath/decabill/frontend/util-configuration';
import { authGuard } from '@forepath/identity/frontend';

import { collectDnsZoneRoutes } from '../contributors/contributor-ui.registry';
import type { ContributorUiModule } from '../contributors/contributor-ui.types';
import { billingAdminGuard } from '../guards/billing-admin.guard';
import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `dns` adds to the console: DNS zones and DNS accounts. */
export function createDnsParts(contributors: readonly ContributorUiModule[]): ConsoleParts {
  return {
    adminPages: [
      {
        path: 'dns-zones',
        canActivate: [authGuard, billingAdminGuard],
        loadComponent: () => import('../dns-zones-page/dns-zones-page.component').then((m) => m.DnsZonesPageComponent),
        title: () => buildPageTitle($localize`:@@featureContainer-dnsZonesPage:DNS zones`),
      },
      {
        path: 'dns-zones/:domainId',
        canActivate: [authGuard, billingAdminGuard],
        data: { dnsDomainsAdmin: true },
        title: () => buildPageTitle($localize`:@@featureContainer-dnsZonePage:DNS zone`),
        children: collectDnsZoneRoutes(contributors),
      },
    ],
    accountPages: [
      // Own accounts at DNS providers.
      {
        path: 'dns',
        loadComponent: () =>
          import('../cloud-accounts/dns-accounts-page/dns-accounts-page.component').then(
            (m) => m.DnsAccountsPageComponent,
          ),
        title: () => buildPageTitle($localize`:@@featureContainer-dnsAccountsPage:DNS accounts`),
      },
      {
        path: 'dns/:id',
        loadComponent: () =>
          import('../cloud-accounts/dns-account-detail-page/dns-account-detail-page.component').then(
            (m) => m.DnsAccountDetailPageComponent,
          ),
        title: () => buildPageTitle($localize`:@@featureContainer-dnsAccountPage:DNS account`),
      },
    ],
    providers: [],
  };
}
