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
export type MetricUnit = (typeof METRIC_UNITS)[number];

export const METRIC_RANGES = ['1h', '24h', '7d', '30d'] as const;
export type MetricRange = (typeof METRIC_RANGES)[number];

/** One line of a chart: points are `[unix milliseconds, value]`, ascending. */
export interface MetricSeries {
  key: string;
  label: string;
  points: Array<[number, number]>;
}

export interface MetricChart {
  key: string;
  title: string;
  unit: MetricUnit;
  series: MetricSeries[];
}

/** Time window asked for; sources may return fewer points (they keep their own resolution / history). */
export interface MetricQuery {
  range: MetricRange;
  from: Date;
  to: Date;
  /** Suggested resolution in seconds (sources may ignore it). */
  stepSeconds: number;
}

export type MetricSourceType = 'provider' | 'addon' | 'node-agent';

/** Charts of one source as returned by the API; `unavailable` sources carry a client-safe reason instead of data. */
export interface ServiceMetricsSource {
  sourceType: MetricSourceType;
  sourceKey: string;
  title: string;
  status: 'ok' | 'unavailable';
  reason?: string;
  charts: MetricChart[];
}

export interface ServiceMetricsResponse {
  range: MetricRange;
  from: string;
  to: string;
  sources: ServiceMetricsSource[];
}
