/** Standard service metrics (`…/items/:itemId/metrics`): charts from the provider and from active add-ons. */

export type MetricUnit =
  | 'percent'
  | 'bytes'
  | 'bytes_per_second'
  | 'ops_per_second'
  | 'packets_per_second'
  | 'count'
  | 'load'
  | 'seconds';
export type MetricRange = '1h' | '24h' | '7d' | '30d';
export const METRIC_RANGES: readonly MetricRange[] = ['1h', '24h', '7d', '30d'];

export interface MetricSeries {
  key: string;
  label: string;
  /** `[unix milliseconds, value]`, ascending. */
  points: Array<[number, number]>;
}

export interface MetricChart {
  key: string;
  title: string;
  unit: MetricUnit;
  series: MetricSeries[];
}

export interface ServiceMetricsSource {
  sourceType: 'provider' | 'node-agent' | 'addon';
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
