import { type ContributionType, defineContributionType } from '@forepath/shared/backend/util-contributors';

import type { BillingAddonModule } from '../addons/addon-module.types';
import type { AddonNavigationEntryDefinition } from '../addons/addon-navigation.utils';
import type { ServiceTabDefinition } from '../addons/service-detail-tabs.utils';
import type { AlertDatasetProvider, DeclaredAlertRule } from '../metrics/alert-rules.types';
import type { DeclaredMeterDefinition } from '../metrics/declared-meter.dto';
import type { PortClaimSource } from '../servers/port-claims.types';
import type { QuickSearchSource } from '../search/quick-search.types';

import type { ServiceCondition } from './service-condition.types';

/** What an add-on shows and measures besides its own work. Each part is a contribution of its own. */
type Part<K extends keyof BillingAddonModule> = { [P in K]-?: NonNullable<BillingAddonModule[P]> };

/** Usage that is counted and can be billed. */
export interface Meters extends Part<'collectMeters'> {
  readonly definitions: readonly DeclaredMeterDefinition[];
}

const CONDITION_NAME = /^[a-z][a-z0-9_]{1,63}$/;

/** A tab on the page of the service. */
export const serviceTab: ContributionType<ServiceTabDefinition> = defineContributionType<ServiceTabDefinition>({
  id: 'decabill.service-tab',
  validate: ({ id, label }) => (id && label ? null : 'the tab needs an id and a label'),
});

/** A page in the sidebar. */
export const navigationEntry: ContributionType<AddonNavigationEntryDefinition> =
  defineContributionType<AddonNavigationEntryDefinition>({ id: 'decabill.navigation-entry' });

/** Charts for the monitoring of the service. */
export const charts: ContributionType<Part<'getMetrics'>> = defineContributionType<Part<'getMetrics'>>({
  id: 'decabill.charts',
});

export const meters: ContributionType<Meters> = defineContributionType<Meters>({
  id: 'decabill.meters',
  validate: ({ definitions }) => (definitions.length > 0 ? null : 'it names no meter'),
});

/** Rules that the Alerts add-on offers for the service. */
export const alertRules: ContributionType<readonly DeclaredAlertRule[]> = defineContributionType<
  readonly DeclaredAlertRule[]
>({
  id: 'decabill.alert-rules',
  validate: (rules) => {
    const keys = rules.map(({ key }) => key);
    const double = keys.find((key, index) => keys.indexOf(key) !== index);

    return double ? `it has two rules "${double}"` : null;
  },
});

/** Values that alert rules can compare. */
export const alertDatasets: ContributionType<AlertDatasetProvider> = defineContributionType<AlertDatasetProvider>({
  id: 'decabill.alert-datasets',
});

/** Facts for the summary of the service. */
export const serviceSummary: ContributionType<Part<'getServiceSummary'>> = defineContributionType<
  Part<'getServiceSummary'>
>({ id: 'decabill.service-summary' });

/** Ports of a server that the contributor takes, so that others choose different ones. */
export const portClaims: ContributionType<PortClaimSource> = defineContributionType<PortClaimSource>({
  id: 'decabill.port-claims',
});

/** Records that the quick search finds. */
export const quickSearch: ContributionType<QuickSearchSource> = defineContributionType<QuickSearchSource>({
  id: 'decabill.quick-search',
});

/** Tasks of customers that need more than a query, see {@link serviceConditions} for the others. */
export const customerTasks: ContributionType<Part<'getCustomerTasks'>> = defineContributionType<
  Part<'getCustomerTasks'>
>({ id: 'decabill.customer-tasks' });

/** Conditions of services that somebody has to take care of. They are tasks in the action center and for customers. */
export const serviceConditions: ContributionType<readonly ServiceCondition[]> = defineContributionType<
  readonly ServiceCondition[]
>({
  id: 'decabill.service-conditions',
  validate: (conditions) => {
    const wrong = conditions.find(({ name }) => !CONDITION_NAME.test(name));

    return wrong ? `the condition "${wrong.name}" has no valid name` : null;
  },
});
