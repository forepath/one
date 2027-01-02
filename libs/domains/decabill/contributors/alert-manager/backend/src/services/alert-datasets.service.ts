import {
  ADDON_MODULES,
  type AddonModulesApi,
  ALERT_SIGNAL_UNITS,
  ALERT_SIGNALS,
  type DeclaredAlertRule,
  PROVIDERS,
  type ProvidersApi,
  resolveItemProvider,
  SERVICE_MEASUREMENTS,
  type ServiceMeasurementsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { ALERT_ADDON_KEY } from '../constants/alert-manager.constants';
import type { AlertDatasetDto } from '../dto/alert-manager.dto';
import type { AlertServiceContext } from '../types/alert-access.types';
import type { AvailableDeclaredRule } from '../types/alert-readings.types';
import { normalizeDeclaredRule } from '../utils/alert-condition.utils';
import { resolveSignal } from '../utils/alert-data.utils';
import { alertModuleContext, withDatasetTimeout } from '../utils/alert-module-data.utils';
import { aggregatePoints } from '../utils/alert-state.utils';

const MAX_MODULE_DATASETS = 500;

/** Everything alerts can look at on a service. */
@Injectable()
export class AlertDatasetsService {
  private readonly logger = new Logger(AlertDatasetsService.name);

  constructor(
    @Inject(ADDON_MODULES) private readonly addonModules: AddonModulesApi,
    @Inject(PROVIDERS) private readonly providers: ProvidersApi,
    @Inject(SERVICE_MEASUREMENTS) private readonly measurements: ServiceMeasurementsApi,
  ) {}

  /** Predefined rules of the provider and of the active add-ons. */
  declaredRules(context: AlertServiceContext): AvailableDeclaredRule[] {
    const provider = resolveItemProvider(context.item);
    const declared: AvailableDeclaredRule[] = [];
    const add = (prefix: string, originName: string, rules: readonly DeclaredAlertRule[] | undefined): void => {
      for (const raw of rules ?? []) {
        const rule = normalizeDeclaredRule(raw);

        if (rule) declared.push({ originKey: `${prefix}:${rule.key}`.slice(0, 200), originName, rule });
      }
    };

    for (const row of context.addons) {
      const module = row.addon?.moduleKey ? this.addonModules.get(row.addon.moduleKey) : undefined;

      if (module) add(`addon:${module.key}`, row.addon?.name ?? module.displayName, module.alertRules);
    }

    if (provider) {
      add(
        `provider:${provider}`,
        this.providers.find(provider)?.displayName ?? provider,
        this.providers.find(provider)?.alertRules,
      );
    }

    return declared;
  }

  /** Datasets of the service with their current value, for the rule form. */
  async catalog(context: AlertServiceContext, now = new Date()): Promise<AlertDatasetDto[]> {
    const service = { subscriptionId: context.subscription.id, itemId: context.item.id };
    const sources = await this.measurements.readCharts(service, '24h');
    // Add-ons with rare samples (e.g. nightly backups) show nothing within a day.
    const longer = await this.measurements.readCharts(service, '30d', (type) => type === 'addon');
    const datasets: AlertDatasetDto[] = [];

    for (const signal of ALERT_SIGNALS) {
      const points = resolveSignal(sources, signal, now, 24 * 60);

      if (points) {
        datasets.push({
          ref: { kind: 'signal', signal },
          label: signal,
          group: null,
          unit: ALERT_SIGNAL_UNITS[signal],
          current: aggregatePoints(points, 'last'),
        });
      }
    }

    const listed = new Set<string>();

    for (const source of [...sources, ...longer]) {
      // Its own samples are the signals above.
      if (source.sourceKey === ALERT_ADDON_KEY) continue;

      for (const chart of source.charts) {
        for (const series of chart.series) {
          const key = `${source.sourceKey}:${chart.key}:${series.key}`;

          if (listed.has(key) || series.points.length === 0) continue;

          listed.add(key);
          datasets.push({
            ref: { kind: 'chart', sourceKey: source.sourceKey, chartKey: chart.key, seriesKey: series.key },
            label: chart.series.length > 1 ? `${chart.title}: ${series.label}` : chart.title,
            group: source.title,
            unit: chart.unit,
            current: aggregatePoints(series.points, 'last'),
          });
        }
      }
    }

    for (const row of context.addons) {
      const provider = row.addon?.moduleKey ? this.addonModules.get(row.addon.moduleKey)?.alertDatasets : undefined;

      if (!provider || !row.addon?.moduleKey) continue;

      try {
        const entries = await withDatasetTimeout(provider.list(alertModuleContext(context, row)));

        for (const entry of entries.slice(0, MAX_MODULE_DATASETS)) {
          datasets.push({
            ref: { kind: 'module', moduleKey: row.addon.moduleKey, datasetKey: entry.key },
            label: entry.label,
            group: entry.group ? `${row.addon.name}: ${entry.group}` : row.addon.name,
            unit: entry.unit,
            current: null,
          });
        }
      } catch (error) {
        this.logger.warn(`Alert datasets of ${row.addon.moduleKey} unavailable: ${(error as Error).message}`);
      }
    }

    for (const meter of await this.measurements.readMeters(context.subscription)) {
      const base = { group: meter.addonName ?? null, label: meter.name };

      datasets.push({
        ...base,
        ref: { kind: 'meter', meterKey: meter.key, measure: 'value' },
        unit: meter.unitLabel ?? null,
        current: meter.aggregatedValue,
      });

      if (meter.effectiveIncludedUsage > 0) {
        datasets.push({
          ...base,
          ref: { kind: 'meter', meterKey: meter.key, measure: 'included_percent' },
          unit: 'percent',
          current: (meter.aggregatedValue / meter.effectiveIncludedUsage) * 100,
        });
      }
    }

    return datasets;
  }
}
