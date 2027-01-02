import { METRIC_RANGES, METRIC_UNITS } from './constants/service-metrics.constants';

export type MetricUnit = (typeof METRIC_UNITS)[number];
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
