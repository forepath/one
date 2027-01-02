import type { CanActivateFn, Route } from '@angular/router';
import type {
  ContributorNavigationArea,
  ContributorNavigationEntry,
  ServiceKind,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { contributorPageLink } from '@forepath/decabill/frontend/util-contributor-host';
import { mergeSettingsLabels, type SettingsLabels } from '@forepath/shared/frontend/util-contributor-ui';

import type {
  DecabillNotificationContext,
  DecabillNotificationPresenters,
} from '../notifications/decabill-notification.types';

import type {
  ContributorNavItem,
  ContributorNgrxRegistration,
  ContributorPage,
  ContributorPageTab,
  ContributorUiModule,
  LazyDnsAccountSection,
  LazyServiceChartLines,
  LazyServiceTab,
  OfferPlanFields,
  OrderPlanFields,
  ServiceDetailTabComponent,
} from './contributor-ui.types';

export { contributorPageLink };

export function collectContributorTabComponents(
  modules: readonly ContributorUiModule[],
): Record<string, ServiceDetailTabComponent> {
  const registry: Record<string, ServiceDetailTabComponent> = {};

  for (const module of modules) {
    for (const [tabId, component] of Object.entries(module.tabComponents ?? {})) {
      if (registry[tabId]) {
        continue;
      }

      registry[tabId] = component;
    }
  }

  return registry;
}

/** Tabs of contributor libraries by tab id (first module wins). They are loaded when they are opened. */
export function collectContributorLazyTabs(modules: readonly ContributorUiModule[]): Record<string, LazyServiceTab> {
  return Object.assign({}, ...[...modules].reverse().map((module) => module.lazyTabs ?? {}));
}

/** What the modules show on the page of an own DNS account, in their order. */
export function collectDnsAccountSections(modules: readonly ContributorUiModule[]): readonly LazyDnsAccountSection[] {
  return modules.flatMap((module) => module.dnsAccountSections ?? []);
}

/** What the modules draw into the charts of a service. */
export function collectServiceChartLines(modules: readonly ContributorUiModule[]): readonly LazyServiceChartLines[] {
  return modules.flatMap((module) => module.serviceChartLines ?? []);
}

/** The page of a DNS zone in the administration (first module wins). */
export function collectDnsZoneRoutes(modules: readonly ContributorUiModule[]): Route[] {
  return modules.flatMap((module) => module.dnsZoneRoutes ?? []).slice(0, 1);
}

/** Localized service tab names by tab id (first module wins). Call after the locale is loaded. */
export function collectContributorTabLabels(modules: readonly ContributorUiModule[]): Record<string, string> {
  return Object.assign({}, ...[...modules].reverse().map((module) => module.tabLabels?.() ?? {}));
}

/** Offer fields per service kind (first module wins). */
export function collectOfferPlanFields(
  modules: readonly ContributorUiModule[],
): Partial<Record<ServiceKind, OfferPlanFields>> {
  return Object.assign({}, ...[...modules].reverse().map((module) => module.offerPlanFields ?? {}));
}

/** Order wizard steps per service kind (first module wins). */
export function collectOrderPlanFields(
  modules: readonly ContributorUiModule[],
): Partial<Record<ServiceKind, OrderPlanFields>> {
  return Object.assign({}, ...[...modules].reverse().map((module) => module.orderPlanFields ?? {}));
}

export function collectContributorNgrx(modules: readonly ContributorUiModule[]): ContributorNgrxRegistration {
  return {
    facades: modules.flatMap((module) => module.ngrx?.facades ?? []),
    states: modules.flatMap((module) => module.ngrx?.states ?? []),
    effects: Object.assign({}, ...modules.map((module) => module.ngrx?.effects ?? {})),
  };
}

export function collectContributorRoutes(modules: readonly ContributorUiModule[]): {
  customer: NonNullable<NonNullable<ContributorUiModule['routes']>['customer']>;
  admin: NonNullable<NonNullable<ContributorUiModule['routes']>['admin']>;
} {
  return {
    customer: modules.flatMap((module) => module.routes?.customer ?? []),
    admin: modules.flatMap((module) => module.routes?.admin ?? []),
  };
}

export function collectContributorNavItems(modules: readonly ContributorUiModule[]): {
  customer: ContributorNavItem[];
  admin: ContributorNavItem[];
} {
  return {
    customer: modules.flatMap((module) => module.navItems?.customer ?? []),
    admin: modules.flatMap((module) => module.navItems?.admin ?? []),
  };
}

/** Route data keys of a contributor page route (read by `contributorPageGuard`). */
export const CONTRIBUTOR_PAGE_ID_DATA_KEY = 'contributorPageId';
export const CONTRIBUTOR_PAGE_AREA_DATA_KEY = 'contributorPageArea';

const CONTRIBUTOR_PAGE_ID_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
const CONTRIBUTOR_PAGE_ICON_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const CONTRIBUTOR_PAGE_FALLBACK_ICON = 'bi-puzzle';

export type ContributorPagesByArea = Record<ContributorNavigationArea, Record<string, ContributorPage>>;

/**
 * Route segments of contributor pages: customer pages live below `/addons/<id>`, admin pages below
 * `/administration/extensions/<id>` (`/administration/addons` is the add-on catalog; the admin sidebar area of these
 * pages is "Extensions").
 */
export const CONTRIBUTOR_PAGE_SEGMENT: Readonly<Record<ContributorNavigationArea, string>> = {
  customer: 'addons',
  admin: 'extensions',
};

/**
 * Pages of all contributors per area, keyed by entry id (first wins per area; ids that are not slugs are skipped). An
 * entry may list one page per area under the same id.
 */
export function collectContributorPages(modules: readonly ContributorUiModule[]): ContributorPagesByArea {
  const pages: ContributorPagesByArea = { customer: {}, admin: {} };

  for (const module of modules) {
    for (const [id, entry] of Object.entries(module.pages ?? {})) {
      if (!CONTRIBUTOR_PAGE_ID_PATTERN.test(id)) {
        continue;
      }

      for (const page of (Array.isArray(entry) ? entry : [entry]) as readonly ContributorPage[]) {
        if (page.area !== 'customer' && page.area !== 'admin') {
          continue;
        }

        if (!Object.prototype.hasOwnProperty.call(pages[page.area], id)) {
          pages[page.area][id] = page;
        }
      }
    }
  }

  return pages;
}

/** Tabs modules add to detail pages of other modules, by page id (a tab id counts once per page, first wins). */
export function collectContributorPageTabs(
  modules: readonly ContributorUiModule[],
): Record<string, readonly ContributorPageTab[]> {
  const tabs: Record<string, ContributorPageTab[]> = {};

  for (const [pageId, entries] of modules.flatMap((module) => Object.entries(module.pageTabs ?? {}))) {
    const page = (tabs[pageId] ??= []);

    page.push(...entries.filter(({ id }) => !page.some((tab) => tab.id === id)));
  }

  return tabs;
}

/**
 * Routes of one area's pages: `addons/<id>` (customer) or `extensions/<id>` (admin) with the page's routes as children, guarded by `canActivate` (the host passes
 * auth, admin and page guards). Mounted at the top level (customer) or below `administration` (admin).
 */
export function buildContributorPageRoutes(
  pages: Record<string, ContributorPage>,
  area: ContributorNavigationArea,
  canActivate: CanActivateFn[],
  title?: (page: ContributorPage) => Route['title'],
): Route[] {
  return Object.entries(pages).map(([id, page]) => ({
    path: `${CONTRIBUTOR_PAGE_SEGMENT[area]}/${id}`,
    canActivate,
    data: { [CONTRIBUTOR_PAGE_ID_DATA_KEY]: id, [CONTRIBUTOR_PAGE_AREA_DATA_KEY]: area },
    ...(title && (page.title ?? page.label) ? { title: title(page) } : {}),
    children: page.routes,
  }));
}

/**
 * Sidebar items of one area: the entries the backend lists for the user that have a page in the console, in backend
 * order. Label and title come from the page (localized), else from the backend.
 */
export function contributorPageNavItems(
  entries: readonly ContributorNavigationEntry[],
  pages: Record<string, ContributorPage>,
  area: ContributorNavigationArea,
): ContributorNavItem[] {
  return entries
    .filter((entry) => Object.prototype.hasOwnProperty.call(pages, entry.id))
    .map((entry) => {
      const page = pages[entry.id];
      const link = contributorPageLink(area, entry.id);
      const label = page.label ?? entry.label;

      return {
        routerLink: link,
        activePaths: [link.join('/')],
        icon: CONTRIBUTOR_PAGE_ICON_PATTERN.test(entry.icon ?? '')
          ? `bi-${entry.icon}`
          : CONTRIBUTOR_PAGE_FALLBACK_ICON,
        navKey: `addon-${entry.id}`,
        label,
        title: page.title ?? label,
      };
    });
}

/** One add-on area with a console page (dashboard "Modules" tab): localized label and description, icon, add-on name, page link. */
export interface ContributorAreaRow {
  id: string;
  label: string;
  /** What the page is for; empty when the page does not say. */
  description: string;
  icon: string;
  moduleName: string;
  link: string;
}

/** The add-on areas the backend lists for the user that have a page in the console, in backend order. */
export function contributorAreaRows(
  entries: readonly ContributorNavigationEntry[],
  pages: Record<string, ContributorPage>,
  area: ContributorNavigationArea,
): ContributorAreaRow[] {
  return contributorPageNavItems(entries, pages, area).map((item, index) => {
    const entry = entries.filter((candidate) => Object.prototype.hasOwnProperty.call(pages, candidate.id))[index];

    return {
      id: entry.id,
      label: item.label,
      description: item.title && item.title !== item.label ? item.title : '',
      icon: item.icon,
      moduleName: entry.moduleName || entry.moduleKey,
      link: item.routerLink.join('/'),
    };
  });
}

/** Host settings labels plus the labels contributors bring for their own settings (host labels win). */
export function withContributorSettingLabels(
  labels: SettingsLabels,
  modules: readonly ContributorUiModule[],
): SettingsLabels {
  return {
    ...mergeSettingsLabels(
      labels,
      modules.map(({ settingLabels }) => ({ labels: { settings: settingLabels ?? {} } })),
    ),
    ...(labels.categoryFallback
      ? {
          categoryFallback: (id, settings) => {
            const fallback = labels.categoryFallback?.(id, settings);
            // `addons_<moduleKey>`: the module's localized name instead of the backend's display name.
            const name = id.startsWith('addons_')
              ? modules.map((module) => module.notificationSources?.()[id.slice('addons_'.length)]).find(Boolean)
              : undefined;

            return fallback && name ? { ...fallback, label: name } : fallback;
          },
        }
      : {}),
  };
}

/** Live notification presenters, module notice presenters and source labels of all contributors (first wins). */
export function collectContributorNotificationPresenters(
  modules: readonly ContributorUiModule[],
  context: DecabillNotificationContext,
): {
  types: DecabillNotificationPresenters;
  notices: DecabillNotificationPresenters;
  sources: Record<string, string>;
} {
  const types: Record<string, DecabillNotificationPresenters[string]> = {};
  const notices: Record<string, DecabillNotificationPresenters[string]> = {};
  const sources: Record<string, string> = {};

  for (const module of modules) {
    for (const [type, presenter] of Object.entries(module.notificationPresenters?.(context) ?? {})) {
      types[type] ??= presenter;
    }

    for (const [code, presenter] of Object.entries(module.noticePresenters?.(context) ?? {})) {
      notices[code] ??= presenter;
    }

    for (const [source, label] of Object.entries(module.notificationSources?.() ?? {})) {
      sources[source] ??= label;
    }
  }

  return { types, notices, sources };
}
