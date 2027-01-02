import { inject } from '@angular/core';
import type { Route } from '@angular/router';
import { type AgenstraUi, assistantConfigurationUi } from '@forepath/agenstra/frontend/util-contributor-host';
import { adminGuard, authGuard } from '@forepath/identity/frontend';
import {
  ContributorInjectorsService,
  type ContributorPageRoute,
  listContributions,
} from '@forepath/shared/frontend/util-contributor-ui';

/** Entry of a contributor in the navigation of the administration. */
export interface ContributorNavItem {
  activePaths: string[];
  group: string;
  icon: string;
  label: string;
  routerLink: string[];
  title: string;
}

const GUARDS = { customer: [authGuard], admin: [authGuard, adminGuard] };
const pagesOf = (uis: readonly AgenstraUi[]): ContributorPageRoute[] => uis.flatMap(({ routes }) => routes ?? []);

function toRoutes(ui: AgenstraUi, { id, area, formerIds = [], label, title, load }: ContributorPageRoute): Route[] {
  return [
    {
      path: id,
      canActivate: GUARDS[area],
      title: title?.() ?? label?.(),
      loadChildren: async () => {
        const [providers, children] = await Promise.all([
          inject(ContributorInjectorsService).loadProviders(ui),
          load(),
        ]);

        return [{ path: '', providers, children }];
      },
    },
    ...formerIds.map((formerId): Route => ({ path: formerId, redirectTo: id, pathMatch: 'full' })),
  ];
}

/** Pages of the contributors. Their code and their state are loaded when they open. */
export function createContributorPageRoutes(uis: readonly AgenstraUi[]): Route[] {
  return uis.flatMap((ui) => (ui.routes ?? []).flatMap((page) => toRoutes(ui, page)));
}

/** Addresses of the administration that belong to contributors. */
export function listContributorAdminPaths(uis: readonly AgenstraUi[]): string[] {
  return pagesOf(uis)
    .filter(({ area }) => area === 'admin')
    .map(({ id }) => `/${id}`);
}

/** The page with the configuration of the agents for all workspaces. */
export function findConfigurationPage(uis: readonly AgenstraUi[]): string | undefined {
  const [configuration] = uis.flatMap((ui) => listContributions(ui, assistantConfigurationUi));

  return configuration && `/${configuration.pageId}`;
}

export function createContributorNavItems(uis: readonly AgenstraUi[]): ContributorNavItem[] {
  return pagesOf(uis).flatMap(({ id, area, formerIds = [], navigation }) =>
    navigation && area === 'admin'
      ? [
          {
            routerLink: [`/${id}`],
            activePaths: [id, ...formerIds].map((path) => `/${path}`),
            group: navigation.group,
            icon: `bi-${navigation.icon}`,
            label: navigation.label(),
            title: navigation.title?.() ?? navigation.label(),
          },
        ]
      : [],
  );
}
