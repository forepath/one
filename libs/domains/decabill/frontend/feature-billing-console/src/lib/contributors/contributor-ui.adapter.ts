import { inject } from '@angular/core';
import type { Route, Routes } from '@angular/router';
import {
  contributorOfferUi,
  customerTaskUi,
  dnsAccountSectionUi,
  dnsZonePageUi,
  type DecabillNotificationContext,
  type DecabillUi,
  navigationUi,
  pageTabUi,
  offerPlanFieldsUi,
  orderPlanFieldsUi,
  serviceChartLinesUi,
  serviceTabUi,
} from '@forepath/decabill/frontend/util-contributor-host';
import {
  ContributorInjectorsService,
  type ContributorPageRoute,
  listContributions,
} from '@forepath/shared/frontend/util-contributor-ui';

import type { ContributorPage, ContributorPageTab, ContributorUiModule } from './contributor-ui.types';

/** Loads the pages together with the state of the contributor. */
function toLazyRoute(ui: DecabillUi, load: () => Promise<Routes>): Route {
  return {
    path: '',
    loadChildren: async () => {
      const [providers, children] = await Promise.all([inject(ContributorInjectorsService).loadProviders(ui), load()]);

      return [{ path: '', providers, children }];
    },
  };
}

function toPage(ui: DecabillUi, { area, label, title, load }: ContributorPageRoute): ContributorPage {
  return {
    area,
    label: label?.(),
    title: title?.() ?? label?.(),
    routes: [toLazyRoute(ui, load)],
  };
}

function toPages(ui: DecabillUi): Record<string, readonly ContributorPage[]> {
  const pages: Record<string, ContributorPage[]> = {};

  for (const route of ui.routes ?? []) (pages[route.id] ??= []).push(toPage(ui, route));

  return pages;
}

function toPageTabs(ui: DecabillUi): Record<string, readonly ContributorPageTab[]> {
  const pages: Record<string, ContributorPageTab[]> = {};

  for (const { pageId, id, label, position, load } of listContributions(ui, pageTabUi)) {
    (pages[pageId] ??= []).push({ id, label: label(), position, lazy: { ui, load } });
  }

  return pages;
}

/**
 * Sorts what the root file of a contributor brings by the places of the console that show it, so that each place finds
 * its part by id.
 */
export function toContributorUiModule(ui: DecabillUi): ContributorUiModule {
  const tabs = listContributions(ui, serviceTabUi);
  const tasks = listContributions(ui, customerTaskUi);

  return {
    navigation: listContributions(ui, navigationUi),
    lazyTabs: Object.fromEntries(tabs.map(({ id, load }) => [id, { ui, load }])),
    tabLabels: () => Object.fromEntries(tabs.flatMap(({ id, label }) => (label ? [[id, label()]] : []))),
    dnsAccountSections: listContributions(ui, dnsAccountSectionUi).map(({ load }) => ({ ui, load })),
    serviceChartLines: listContributions(ui, serviceChartLinesUi).map(({ load }) => ({ ui, load })),
    dnsZoneRoutes: listContributions(ui, dnsZonePageUi).map(({ load }) =>
      toLazyRoute(ui, async () => [{ path: '', component: await load() }]),
    ),
    orderPlanFields: Object.fromEntries(
      listContributions(ui, orderPlanFieldsUi).map(({ serviceKind, stepLabel, load }) => [
        serviceKind,
        { ui, load, stepLabel: stepLabel() },
      ]),
    ),
    offerPlanFields: Object.fromEntries(
      listContributions(ui, offerPlanFieldsUi).map(({ serviceKind, load }) => [serviceKind, { ui, load }]),
    ),
    pages: toPages(ui),
    pageTabs: toPageTabs(ui),
    offers: listContributions(ui, contributorOfferUi).map((offer) => ({ ...offer, ui })),
    settingLabels: { ...ui.labels?.settings },
    notificationPresenters: (context: DecabillNotificationContext) => ui.notices?.(context).events ?? {},
    noticePresenters: (context: DecabillNotificationContext) => ui.notices?.(context).codes ?? {},
    notificationSources: () => ({ [ui.key]: ui.displayName() }),
    quickSearchKinds: () => ui.quickSearch?.() ?? {},
    customerTaskPresenters: () => Object.assign({}, ...tasks.map((presenters) => presenters())),
  };
}
