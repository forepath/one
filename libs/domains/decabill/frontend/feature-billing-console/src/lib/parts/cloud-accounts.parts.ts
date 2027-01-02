import { buildPageTitle } from '@forepath/decabill/frontend/util-configuration';

import type { ConsoleParts } from '../types/console-parts.types';

/** What the area `cloud-accounts` adds to the console: accounts at cloud providers. */
export function createCloudAccountsParts(): ConsoleParts {
  return {
    accountPages: [
      {
        path: '',
        pathMatch: 'full',
        loadComponent: () =>
          import('../cloud-accounts/cloud-accounts-page/cloud-accounts-page.component').then(
            (m) => m.CloudAccountsPageComponent,
          ),
        title: () => buildPageTitle($localize`:@@featureContainer-cloudAccountsPage:Cloud accounts`),
      },
      // Own accounts at domain registrars: the same list, their details open under `:id`.
      {
        path: 'domains',
        data: { kind: 'domain' },
        loadComponent: () =>
          import('../cloud-accounts/cloud-accounts-page/cloud-accounts-page.component').then(
            (m) => m.CloudAccountsPageComponent,
          ),
        title: () => buildPageTitle($localize`:@@featureContainer-domainAccountsPage:Domain accounts`),
      },
      {
        path: ':id',
        loadComponent: () =>
          import('../cloud-accounts/cloud-account-detail-page/cloud-account-detail-page.component').then(
            (m) => m.CloudAccountDetailPageComponent,
          ),
        title: () => buildPageTitle($localize`:@@featureContainer-cloudAccountPage:Cloud account`),
      },
    ],
    providers: [],
  };
}
