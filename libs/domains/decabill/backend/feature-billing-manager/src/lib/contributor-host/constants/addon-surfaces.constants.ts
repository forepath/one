import {
  alertDatasets,
  alertRules,
  type BillingAddonModule,
  charts,
  customerTasks,
  meters,
  navigationEntry,
  portClaims,
  quickSearch,
  serviceConditions,
  serviceSummary,
  serviceTab,
} from '@forepath/decabill/backend/util-contributor-host';
import { accept, type AnyContributionHandler, type ContributionType } from '@forepath/shared/backend/util-contributors';

import { AddonModuleRegistryService } from '../../services/addon-module-registry.service';
import { PortClaimsService } from '../port-claims.service';

/** Adds a contribution to the add-on of the same contributor. */
const surface = <T>(
  type: ContributionType<T>,
  extend: (value: T, module: BillingAddonModule) => Partial<BillingAddonModule>,
): AnyContributionHandler =>
  accept(type, ({ registration, get }, value) =>
    get(AddonModuleRegistryService).extend(registration.key, (module) => extend(value, module)),
  );

/** What an add-on shows and measures. The host asks the add-on for it, wherever it comes from. */
export const ADDON_SURFACES: readonly AnyContributionHandler[] = [
  surface(serviceTab, (tab, { serviceTabs = [] }) => ({ serviceTabs: [...serviceTabs, tab] })),
  surface(navigationEntry, (entry, { navigationEntries = [] }) => ({
    navigationEntries: [...navigationEntries, entry],
  })),
  surface(quickSearch, (source, module) => ({ quickSearch: [...(module.quickSearch ?? []), source] })),
  surface(alertRules, (rules, module) => ({ alertRules: [...(module.alertRules ?? []), ...rules] })),
  surface(alertDatasets, (datasets) => ({ alertDatasets: datasets })),
  surface(charts, (source) => ({ getMetrics: source.getMetrics.bind(source) })),
  surface(meters, (source) => ({
    meters: [...source.definitions],
    collectMeters: source.collectMeters.bind(source),
  })),
  surface(serviceSummary, (source) => ({ getServiceSummary: source.getServiceSummary.bind(source) })),
  surface(customerTasks, (source) => ({ getCustomerTasks: source.getCustomerTasks.bind(source) })),
  accept(portClaims, ({ registration, get }, source) => get(PortClaimsService).register(registration.key, source)),
  // The action center and the tasks of customers read them directly, see `listServiceConditions`
  accept(serviceConditions, () => undefined),
];
