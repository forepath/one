import { inject } from '@angular/core';
import {
  customerTaskUi,
  type DecabillNotificationContext,
  type DecabillUi,
  serviceTabUi,
} from '@forepath/decabill/frontend/util-contributor-host';
import {
  ContributorInjectorsService,
  type ContributorPageRoute,
  listContributions,
} from '@forepath/shared/frontend/util-contributor-ui';

import type { ContributorPage, ContributorUiModule } from './contributor-ui.types';

function toPage(ui: DecabillUi, { area, label, title, load }: ContributorPageRoute): ContributorPage {
  return {
    area,
    label: label?.(),
    title: title?.() ?? label?.(),
    routes: [
      {
        path: '',
        loadChildren: async () => {
          const [providers, children] = await Promise.all([
            inject(ContributorInjectorsService).loadProviders(ui),
            load(),
          ]);

          return [{ path: '', providers, children }];
        },
      },
    ],
  };
}

function toPages(ui: DecabillUi): Record<string, readonly ContributorPage[]> {
  const pages: Record<string, ContributorPage[]> = {};

  for (const route of ui.routes ?? []) (pages[route.id] ??= []).push(toPage(ui, route));

  return pages;
}

/**
 * Turns the root file of a contributor library into the entries that the console works with today. It goes away when
 * the last contributor is a library.
 */
export function toContributorUiModule(ui: DecabillUi): ContributorUiModule {
  const tabs = listContributions(ui, serviceTabUi);
  const tasks = listContributions(ui, customerTaskUi);

  return {
    lazyTabs: Object.fromEntries(tabs.map(({ id, load }) => [id, { ui, load }])),
    tabLabels: () => Object.fromEntries(tabs.flatMap(({ id, label }) => (label ? [[id, label()]] : []))),
    pages: toPages(ui),
    settingLabels: { ...ui.labels?.settings },
    notificationPresenters: (context: DecabillNotificationContext) => ui.notices?.(context).events ?? {},
    noticePresenters: (context: DecabillNotificationContext) => ui.notices?.(context).codes ?? {},
    notificationSources: () => ({ [ui.key]: ui.displayName() }),
    quickSearchKinds: () => ui.quickSearch?.() ?? {},
    customerTaskPresenters: () => Object.assign({}, ...tasks.map((presenters) => presenters())),
  };
}
