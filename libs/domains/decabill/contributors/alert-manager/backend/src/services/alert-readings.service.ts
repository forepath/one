import {
  ADDON_MODULES,
  type AddonModulesApi,
  ALERT_SIGNAL_UNITS,
  type AlertDatasetRef,
  type AlertMetricCondition,
  type AlertSignal,
  type MetricRange,
  PROVIDERS,
  type ProvidersApi,
  resolveItemProvider,
  SERVICE_MEASUREMENTS,
  type ServiceMeasurementsApi,
  type ServiceMetricsSource,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { ALERT_ADDON_KEY } from '../constants/alert-manager.constants';
import type { AlertServiceContext } from '../types/alert-access.types';
import type { AlertPoints, AlertRuleQuery, AlertRuleReading } from '../types/alert-readings.types';
import { rangeForWindow } from '../utils/alert-condition.utils';
import { chartPoints, resolveSignal } from '../utils/alert-data.utils';
import { alertModuleContext, withDatasetTimeout } from '../utils/alert-module-data.utils';
import { aggregatePoints } from '../utils/alert-state.utils';

/** The current values of what rules look at. */
@Injectable()
export class AlertReadingsService {
  private readonly logger = new Logger(AlertReadingsService.name);

  constructor(
    @Inject(ADDON_MODULES) private readonly addonModules: AddonModulesApi,
    @Inject(PROVIDERS) private readonly providers: ProvidersApi,
    @Inject(SERVICE_MEASUREMENTS) private readonly measurements: ServiceMeasurementsApi,
  ) {}

  /** Values of rules, read with as few requests as possible. `takeRemote` grants one provider request (budget). */
  async read(
    context: AlertServiceContext,
    rules: readonly AlertRuleQuery[],
    now: Date,
    takeRemote: () => boolean = () => true,
  ): Promise<Map<string, AlertRuleReading>> {
    const readings = new Map<string, AlertRuleReading>();
    const byRange = new Map<MetricRange, AlertRuleQuery[]>();

    for (const rule of rules) {
      const { dataset, windowMinutes } = rule.condition;

      if (dataset.kind !== 'signal' && dataset.kind !== 'chart') continue;

      const range = rangeForWindow(windowMinutes);

      byRange.set(range, [...(byRange.get(range) ?? []), rule]);
    }

    // One provider request per service and check: the period that has waited longest, the others in the next checks.
    const waiting = (group: readonly AlertRuleQuery[]): number =>
      Math.min(...group.map((rule) => (rule.remoteDue ? (rule.waitingSince ?? 0) : Infinity)));
    let asked = false;
    const takeOne = (): boolean => !asked && (asked = takeRemote());
    const ordered = [...byRange]
      .map(([range, group]) => ({ range, group, since: waiting(group) }))
      .sort((a, b) => (a.since === b.since ? 0 : a.since < b.since ? -1 : 1));

    for (const { range, group } of ordered) {
      await this.readCharts(context, range, group, now, takeOne, readings);
    }

    await this.readModules(context, rules, now, readings);
    await this.readMeters(context, rules, readings);

    return readings;
  }

  private async readCharts(
    context: AlertServiceContext,
    range: MetricRange,
    rules: readonly AlertRuleQuery[],
    now: Date,
    takeRemote: () => boolean,
    readings: Map<string, AlertRuleReading>,
  ): Promise<void> {
    const service = { subscriptionId: context.subscription.id, itemId: context.item.id };
    const provider = resolveItemProvider(context.item);
    const addonKeys = new Set<string>();
    const isProviderChart = (dataset: AlertDatasetRef): boolean =>
      dataset.kind === 'chart' && !!provider && dataset.sourceKey === provider;

    for (const { condition } of rules) {
      if (condition.dataset.kind === 'signal') addonKeys.add(ALERT_ADDON_KEY);

      if (condition.dataset.kind === 'chart') addonKeys.add(condition.dataset.sourceKey);
    }

    const stored = await this.measurements.readCharts(
      service,
      range,
      (type, key) => type === 'node-agent' || (type === 'addon' && addonKeys.has(key)),
    );
    const open: AlertRuleQuery[] = [];

    for (const rule of rules) {
      const reading = isProviderChart(rule.condition.dataset) ? null : this.readFrom(stored, rule.condition, now);

      if (reading && (reading === 'failed' || (reading !== 'deferred' && reading.value !== null)))
        readings.set(rule.id, reading);
      else if (provider && (rule.condition.dataset.kind === 'signal' || isProviderChart(rule.condition.dataset))) {
        open.push(rule);
      } else readings.set(rule.id, reading ?? { value: null, unit: null });
    }

    if (open.length === 0) return;

    const remote = !this.providers.find(provider ?? '')?.hasServerMetrics
      ? []
      : open.some((rule) => rule.remoteDue) && takeRemote()
        ? await this.measurements.readCharts(service, range, (type) => type === 'provider')
        : null;

    for (const rule of open) {
      readings.set(rule.id, remote === null ? 'deferred' : this.readFrom(remote, rule.condition, now));
    }
  }

  private readFrom(
    sources: readonly ServiceMetricsSource[],
    condition: AlertMetricCondition,
    now: Date,
  ): AlertRuleReading {
    const { dataset, windowMinutes, aggregation } = condition;

    if (dataset.kind === 'signal') {
      const points = resolveSignal(sources, dataset.signal as AlertSignal, now, windowMinutes);

      // A source that does not answer is not the same as a server without values.
      return points || !sources.some((source) => source.status === 'unavailable')
        ? { value: aggregatePoints(points ?? [], aggregation), unit: ALERT_SIGNAL_UNITS[dataset.signal] }
        : 'failed';
    }

    if (dataset.kind !== 'chart') return { value: null, unit: null };

    if (sources.some((source) => source.sourceKey === dataset.sourceKey && source.status === 'unavailable')) {
      return 'failed';
    }

    const found = chartPoints(sources, dataset, now, windowMinutes);

    return { value: aggregatePoints(found?.points ?? [], aggregation), unit: found?.unit ?? null };
  }

  private async readModules(
    context: AlertServiceContext,
    rules: readonly AlertRuleQuery[],
    now: Date,
    readings: Map<string, AlertRuleReading>,
  ): Promise<void> {
    const units = new Map<string, Map<string, string> | null>();

    for (const { id, condition } of rules) {
      const { dataset, windowMinutes, aggregation } = condition;

      if (dataset.kind !== 'module') continue;

      const row = context.addons.find(({ addon }) => addon?.moduleKey === dataset.moduleKey);
      const provider = row ? this.addonModules.get(dataset.moduleKey)?.alertDatasets : undefined;

      if (!row || !provider) {
        readings.set(id, { value: null, unit: null });
        continue;
      }

      const moduleContext = alertModuleContext(context, row);

      try {
        if (!units.has(dataset.moduleKey)) {
          const entries = await withDatasetTimeout(provider.list(moduleContext));

          units.set(dataset.moduleKey, new Map(entries.map((entry) => [entry.key, entry.unit])));
        }

        const from = new Date(now.getTime() - Math.max(windowMinutes, 12) * 60_000);
        const points: AlertPoints = await withDatasetTimeout(
          provider.read(moduleContext, dataset.datasetKey, { from, to: now }),
        );

        readings.set(id, {
          value: aggregatePoints(points, aggregation),
          unit: units.get(dataset.moduleKey)?.get(dataset.datasetKey) ?? null,
        });
      } catch (error) {
        this.logger.warn(`Alert dataset of ${dataset.moduleKey} unavailable: ${(error as Error).message}`);
        readings.set(id, 'failed');
      }
    }
  }

  private async readMeters(
    context: AlertServiceContext,
    rules: readonly AlertRuleQuery[],
    readings: Map<string, AlertRuleReading>,
  ): Promise<void> {
    const meterRules = rules.filter(({ condition }) => condition.dataset.kind === 'meter');

    if (meterRules.length === 0) return;

    const meters = meterRules.some((rule) => rule.remoteDue)
      ? await this.measurements.readMeters(context.subscription)
      : null;

    for (const { id, condition } of meterRules) {
      const { dataset } = condition;

      if (dataset.kind !== 'meter') continue;

      const meter = meters?.find((entry) => entry.key === dataset.meterKey);

      if (!meters) {
        readings.set(id, 'deferred');
      } else if (!meter) {
        readings.set(id, { value: null, unit: null });
      } else if (dataset.measure === 'value') {
        readings.set(id, { value: meter.aggregatedValue, unit: meter.unitLabel?.slice(0, 32) ?? null });
      } else {
        readings.set(id, {
          value: meter.effectiveIncludedUsage > 0 ? (meter.aggregatedValue / meter.effectiveIncludedUsage) * 100 : null,
          unit: 'percent',
        });
      }
    }
  }
}
