import type { AddonMetricsContext } from '../services/addon-module-registry.service';

import type { MetricUnit } from './service-metrics.types';

/**
 * Alert contracts between the Alerts add-on and everything that delivers data: provider modules and add-on modules
 * (first-party and plugins) declare predefined rules and, optionally, datasets beyond their Monitoring charts. The
 * declarations do nothing on their own: only services with the Alerts add-on active are evaluated.
 */

export const ALERT_SEVERITIES = ['info', 'warning', 'danger'] as const;
export type AlertSeverity = (typeof ALERT_SEVERITIES)[number];

export const ALERT_AGGREGATIONS = ['avg', 'max', 'min', 'last'] as const;
export type AlertAggregation = (typeof ALERT_AGGREGATIONS)[number];

export const ALERT_COMPARATORS = ['gt', 'gte', 'lt', 'lte'] as const;
export type AlertComparator = (typeof ALERT_COMPARATORS)[number];

/**
 * Values every server has, independent of who reports them (chart and series keys differ per source). The Alerts add-on
 * picks the best source of a service: node agent, own host samples, provider.
 */
export const ALERT_SIGNALS = [
  'cpu_percent',
  'memory_percent',
  'disk_percent',
  'load1',
  'load5',
  'load15',
  'network_in',
  'network_out',
] as const;
export type AlertSignal = (typeof ALERT_SIGNALS)[number];

export const ALERT_SIGNAL_UNITS: Readonly<Record<AlertSignal, MetricUnit>> = {
  cpu_percent: 'percent',
  memory_percent: 'percent',
  disk_percent: 'percent',
  load1: 'load',
  load5: 'load',
  load15: 'load',
  network_in: 'bytes_per_second',
  network_out: 'bytes_per_second',
};

/** What a rule looks at. */
export type AlertDatasetRef =
  | { kind: 'signal'; signal: AlertSignal }
  /** One series of a Monitoring chart (`sourceKey` as in `ServiceMetricsSource`). */
  | { kind: 'chart'; sourceKey: string; chartKey: string; seriesKey: string }
  /** Dataset of an add-on module's {@link AlertDatasetProvider} (e.g. the memory of one container). */
  | { kind: 'module'; moduleKey: string; datasetKey: string }
  /** Usage meter of the current billing period: the value, or its share of the included usage in percent. */
  | { kind: 'meter'; meterKey: string; measure: 'value' | 'included_percent' };

/** Threshold rule over a dataset. */
export interface AlertMetricCondition {
  type: 'metric';
  dataset: AlertDatasetRef;
  aggregation: AlertAggregation;
  windowMinutes: number;
  comparator: AlertComparator;
  threshold: number;
  /** The condition has to hold this long before the alert fires (0: at once). */
  forMinutes: number;
  /** Value the dataset has to come back to; missing: the threshold itself. */
  recoveryThreshold?: number;
  /** Missing data: keep the state (default) or alert. */
  noData?: 'ignore' | 'alert';
}

/**
 * Follows an existing module notice (`addon.notice`, e.g. `antivirus.daemon_inactive`): fires with the notice and
 * resolves when the module resolves it.
 */
export interface AlertNoticeCondition {
  type: 'notice';
  code: string;
}

export type AlertCondition = AlertMetricCondition | AlertNoticeCondition;

/**
 * Predefined rule of a provider or add-on module. Customers see it locked and can only switch it on or off per service.
 * It applies to services with that provider or with that add-on active.
 */
export interface DeclaredAlertRule {
  /** Stable slug, unique within the module. Charts of the module itself: `sourceKey` = provider id / catalog key. */
  readonly key: string;
  readonly name: { en: string; de: string };
  readonly description?: { en: string; de: string };
  readonly severity: AlertSeverity;
  readonly condition: AlertCondition;
  /** Default true. */
  readonly enabledByDefault?: boolean;
}

/** Dataset an add-on module offers besides its Monitoring charts. */
export interface AlertDatasetDescriptor {
  /** Stable on the service (names, never ids that change when something is recreated). */
  key: string;
  label: string;
  /** Group in the picker (e.g. the container name). */
  group?: string;
  unit: MetricUnit;
}

/** Optional datasets of an add-on module for alert rules. Stored values only, no remote calls. */
export interface AlertDatasetProvider {
  list(ctx: AddonMetricsContext): Promise<AlertDatasetDescriptor[]>;
  /** Points `[unix milliseconds, value]`, ascending; an unknown key yields none. */
  read(ctx: AddonMetricsContext, key: string, window: { from: Date; to: Date }): Promise<Array<[number, number]>>;
}

export const ALERT_RULE_KEY_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
