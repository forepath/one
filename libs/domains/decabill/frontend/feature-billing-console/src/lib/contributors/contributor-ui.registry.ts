import type { SettingsAdminLabels } from '@forepath/shared/frontend/feature-settings';

import type {
  DecabillNotificationContext,
  DecabillNotificationPresenters,
} from '../notifications/decabill-notification.types';

import type {
  ContributorNavItem,
  ContributorNgrxRegistration,
  ContributorUiModule,
  ServiceDetailTabComponent,
} from './contributor-ui.types';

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

/** Host settings labels plus the labels contributors bring for their own settings (host labels win). */
export function withContributorSettingLabels(
  labels: SettingsAdminLabels,
  modules: readonly ContributorUiModule[],
): SettingsAdminLabels {
  return {
    ...labels,
    settings: Object.assign({}, ...modules.map((module) => module.settingLabels ?? {}), labels.settings),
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
