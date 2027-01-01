import { Injectable, Logger } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import type { SubscriptionAddonEntity } from '../../../entities/subscription-addon.entity';
import {
  ALERT_SIGNAL_UNITS,
  ALERT_SIGNALS,
  type AlertDatasetProvider,
  type AlertDatasetRef,
  type AlertMetricCondition,
  type AlertSignal,
  type DeclaredAlertRule,
} from '../../../metrics/alert-rules.types';
import { ServiceMetricsService, type ServiceMetricsSourceFilter } from '../../../metrics/service-metrics.service';
import type { MetricRange, ServiceMetricsSource } from '../../../metrics/service-metrics.types';
import { AddonModuleRegistryService, type AddonMetricsContext } from '../../../services/addon-module-registry.service';
import { MeterBillingService } from '../../../services/meter-billing.service';
import { ProviderModuleRegistryService } from '../../../services/provider-module-registry.service';
import { ProviderRegistryService } from '../../../services/provider-registry.service';
import { resolveItemProvider } from '../../../utils/provider-selection.utils';
import { ALERT_ADDON_KEY } from '../constants/alert-manager.constants';
import type { AlertDatasetDto } from '../dto/alert-manager.dto';
import { normalizeDeclaredRule, rangeForWindow } from '../utils/alert-condition.utils';
import { chartPoints, resolveSignal, type Points } from '../utils/alert-data.utils';
import { aggregatePoints } from '../utils/alert-state.utils';

import type { AlertServiceContext } from './alert-access.service';

const DATASET_TIMEOUT_MS = 20_000;
const MAX_MODULE_DATASETS = 500;

/** Predefined rule of a module that is active on the service. */
export interface AvailableDeclaredRule {
  originKey: string;
  /** Name of the add-on or provider. */
  originName: string;
  rule: DeclaredAlertRule;
}

export interface AlertRuleQuery {
  id: string;
  condition: AlertMetricCondition;
  /** Whether values that are not stored may be read for this rule now (provider API, usage meters). */
  remoteDue: boolean;
  /** Last answer or failure of the source (ms), 0 when it was never asked. */
  waitingSince?: number;
}

/**
 * The state stays as it is with `deferred` (not asked: not due, or no request left) and with `failed` (asked, but the
 * source did not answer).
 */
export type AlertRuleReading = { value: number | null; unit: string | null } | 'deferred' | 'failed';

/** Everything alerts can look at on a service, and the values of it. */
@Injectable()
export class AlertDatasetsService {
  private readonly logger = new Logger(AlertDatasetsService.name);

  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly addonModules: AddonModuleRegistryService,
    private readonly providerModules: ProviderModuleRegistryService,
    private readonly providers: ProviderRegistryService,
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
        this.providers.getProvider(provider)?.displayName ?? provider,
        this.providerModules.get(provider)?.alertRules,
      );
    }

    return declared;
  }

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

  /** Datasets of the service with their current value, for the rule form. */
  async catalog(context: AlertServiceContext, now = new Date()): Promise<AlertDatasetDto[]> {
    const sources = await this.sources(context, '24h');
    // Add-ons with rare samples (e.g. nightly backups) show nothing within a day.
    const longer = await this.sources(context, '30d', (type) => type === 'addon');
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
      const provider = this.datasetProvider(row);

      if (!provider || !row.addon?.moduleKey) continue;

      try {
        const entries = await withTimeout(provider.list(this.moduleContext(context, row)));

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

    for (const meter of await this.meters(context)) {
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

  private async readCharts(
    context: AlertServiceContext,
    range: MetricRange,
    rules: readonly AlertRuleQuery[],
    now: Date,
    takeRemote: () => boolean,
    readings: Map<string, AlertRuleReading>,
  ): Promise<void> {
    const provider = resolveItemProvider(context.item);
    const addonKeys = new Set<string>();
    const isProviderChart = (dataset: AlertDatasetRef): boolean =>
      dataset.kind === 'chart' && !!provider && dataset.sourceKey === provider;

    for (const { condition } of rules) {
      if (condition.dataset.kind === 'signal') addonKeys.add(ALERT_ADDON_KEY);

      if (condition.dataset.kind === 'chart') addonKeys.add(condition.dataset.sourceKey);
    }

    const stored = await this.sources(
      context,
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

    const remote =
      this.providerModules.get(provider ?? '')?.getServerMetrics === undefined
        ? []
        : open.some((rule) => rule.remoteDue) && takeRemote()
          ? await this.sources(context, range, (type) => type === 'provider')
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
      const provider = row ? this.datasetProvider(row) : undefined;

      if (!row || !provider) {
        readings.set(id, { value: null, unit: null });
        continue;
      }

      const moduleContext = this.moduleContext(context, row);

      try {
        if (!units.has(dataset.moduleKey)) {
          const entries = await withTimeout(provider.list(moduleContext));

          units.set(dataset.moduleKey, new Map(entries.map((entry) => [entry.key, entry.unit])));
        }

        const from = new Date(now.getTime() - Math.max(windowMinutes, 12) * 60_000);
        const points: Points = await withTimeout(provider.read(moduleContext, dataset.datasetKey, { from, to: now }));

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

    const meters = meterRules.some((rule) => rule.remoteDue) ? await this.meters(context) : null;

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

  /** BillingModule services are looked up at run time: it imports the contributors. */
  private async sources(
    context: AlertServiceContext,
    range: MetricRange,
    wants?: ServiceMetricsSourceFilter,
  ): Promise<ServiceMetricsSource[]> {
    const metrics = this.moduleRef.get(ServiceMetricsService, { strict: false });

    return (await metrics.getMetrics(context.subscription.id, context.item.id, { asAdmin: true }, range, wants))
      .sources;
  }

  private async meters(context: AlertServiceContext) {
    return await this.moduleRef
      .get(MeterBillingService, { strict: false })
      .buildSubscriptionMeterSummaries({ subscription: context.subscription });
  }

  private datasetProvider(row: SubscriptionAddonEntity): AlertDatasetProvider | undefined {
    return row.addon?.moduleKey ? this.addonModules.get(row.addon.moduleKey)?.alertDatasets : undefined;
  }

  private moduleContext(context: AlertServiceContext, row: SubscriptionAddonEntity): AddonMetricsContext {
    return {
      subscriptionId: context.subscription.id,
      subscriptionItemId: context.item.id,
      addonId: row.addonId,
      addonKey: row.addon?.key ?? '',
      provider: resolveItemProvider(context.item) ?? '',
      providerReference: context.item.providerReference,
      configSnapshot: row.configSnapshot,
      hostname: context.item.hostname,
    };
  }
}

async function withTimeout<T>(promise: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;

  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error('Timed out')), DATASET_TIMEOUT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
