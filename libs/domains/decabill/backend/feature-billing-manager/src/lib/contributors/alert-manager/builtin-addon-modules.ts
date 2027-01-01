import type { BillingAddonModule } from '../../services/addon-module-registry.service';
import { clampContributorJobIntervalMs } from '../../utils/contributor-job.types';
import { BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES } from '../../utils/os-image.utils';

import { ALERT_QUICK_SEARCH } from './alert-manager.quick-search';
import {
  ALERT_ADDON_KEY,
  ALERT_CHANNELS_ENTRY_ID,
  ALERT_CHANNELS_ICON,
  ALERT_DISPLAY_NAME,
  ALERT_EVALUATE_JOB,
  ALERT_HOST_SAMPLE_INTERVAL_MS,
  ALERT_HOST_SAMPLES_JOB,
  ALERT_MAINTENANCE_JOB,
  ALERT_MODULE_KEY,
  ALERT_PRESETS_ENTRY_ID,
  ALERT_PRESETS_ICON,
  ALERT_TAB_ID,
} from './constants/alert-manager.constants';
import { ALERT_SETTINGS } from './constants/alert-manager.settings';
import type { AlertEvaluatorService } from './services/alert-evaluator.service';
import type { AlertLifecycleService } from './services/alert-lifecycle.service';
import { ALERT_DEFAULT_RULES } from './utils/alert-default-rules.utils';

/**
 * First-party Alerts add-on module: rules on everything the Monitoring charts and usage meters show, with channels and
 * presets. Works with every provider; nothing is installed on the server.
 */
export function createBuiltinAddonModules(
  deps: { lifecycle?: AlertLifecycleService; evaluator?: AlertEvaluatorService } = {},
): BillingAddonModule[] {
  const { lifecycle, evaluator } = deps;

  return [
    {
      key: ALERT_MODULE_KEY,
      displayName: ALERT_DISPLAY_NAME,
      integratedCatalogAddon: {
        key: ALERT_ADDON_KEY,
        name: ALERT_DISPLAY_NAME,
        description: 'Alerts on server metrics and usage by email, webhook, Slack, Discord and Microsoft Teams.',
        compatibleOsImages: BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES,
      },
      settings: ALERT_SETTINGS,
      quickSearch: ALERT_QUICK_SEARCH,
      serviceTabs: [{ id: ALERT_TAB_ID, label: ALERT_DISPLAY_NAME, order: 90 }],
      navigationEntries: (['customer', 'admin'] as const).flatMap((area) => [
        { id: ALERT_CHANNELS_ENTRY_ID, area, label: 'Alert channels', icon: ALERT_CHANNELS_ICON, order: 80 },
        { id: ALERT_PRESETS_ENTRY_ID, area, label: 'Alert presets', icon: ALERT_PRESETS_ICON, order: 81 },
      ]),
      alertRules: ALERT_DEFAULT_RULES,
      jobs:
        lifecycle && evaluator
          ? [
              {
                key: ALERT_EVALUATE_JOB,
                // Slightly under a minute: the collector ticks every minute.
                intervalMs: clampContributorJobIntervalMs(50_000),
                run: (ctx) => evaluator.evaluateTenant(ctx.now),
              },
              {
                key: ALERT_HOST_SAMPLES_JOB,
                intervalMs: clampContributorJobIntervalMs(ALERT_HOST_SAMPLE_INTERVAL_MS - 10_000),
                run: (ctx) => lifecycle.collectTenant(ctx.now),
              },
              {
                key: ALERT_MAINTENANCE_JOB,
                intervalMs: clampContributorJobIntervalMs(5 * 60_000),
                run: (ctx) => lifecycle.maintain(ctx.now),
              },
            ]
          : [],
      async provision(ctx): Promise<void> {
        await lifecycle?.provision(ctx);
      },
      async teardown(ctx): Promise<void> {
        await lifecycle?.teardown(ctx);
      },
      ...(lifecycle
        ? {
            getServiceSummary: (ctx) => lifecycle.summary(ctx.subscriptionItemId),
            getCustomerTasks: (ctx) => lifecycle.customerTasks(ctx),
            getMetrics: (ctx, query) => lifecycle.metrics(ctx.subscriptionItemId, query),
          }
        : {}),
    },
  ];
}
