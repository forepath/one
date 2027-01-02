/**
 * Standard service metrics: named charts of timestamped series, delivered by providers (live from their API), module
 * add-ons (first-party and plugins) and script add-ons (collected over SSH). The console renders every chart with one
 * generic component, so no source needs frontend code.
 */

export const METRIC_UNITS = [
  'percent',
  'bytes',
  'bytes_per_second',
  'ops_per_second',
  'packets_per_second',
  'count',
  'load',
  'seconds',
] as const;

export const METRIC_RANGES = ['1h', '24h', '7d', '30d'] as const;

export const MAX_METRIC_CHARTS = 12;

export const MAX_METRIC_SERIES = 8;

/** Points per series sent to the console (longer series are downsampled by averaging). */
export const MAX_METRIC_POINTS = 360;

/** Message safe to show to customers for a failing source (no provider details). */
export const METRICS_SOURCE_UNAVAILABLE = 'Metrics are not available right now';
