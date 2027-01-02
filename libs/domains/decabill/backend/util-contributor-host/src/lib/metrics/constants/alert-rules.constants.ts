import type { MetricUnit } from '../service-metrics.types';

/**
 * Alert contracts between the Alerts add-on and everything that delivers data: provider modules and add-on modules
 * (first-party and plugins) declare predefined rules and, optionally, datasets beyond their Monitoring charts. The
 * declarations do nothing on their own: only services with the Alerts add-on active are evaluated.
 */

export const ALERT_SEVERITIES = ['info', 'warning', 'danger'] as const;

export const ALERT_AGGREGATIONS = ['avg', 'max', 'min', 'last'] as const;

export const ALERT_COMPARATORS = ['gt', 'gte', 'lt', 'lte'] as const;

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

export const ALERT_SIGNAL_UNITS: Readonly<Record<(typeof ALERT_SIGNALS)[number], MetricUnit>> = {
  cpu_percent: 'percent',
  memory_percent: 'percent',
  disk_percent: 'percent',
  load1: 'load',
  load5: 'load',
  load15: 'load',
  network_in: 'bytes_per_second',
  network_out: 'bytes_per_second',
};

export const ALERT_RULE_KEY_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
