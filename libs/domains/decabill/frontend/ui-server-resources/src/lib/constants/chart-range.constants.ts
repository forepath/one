import type { ChartRange, MetricRange } from '../types/chart-range.types';

export const METRIC_RANGES: readonly MetricRange[] = ['1h', '24h', '7d', '30d'];

/** Labels of the ranges (shared by every chart header). */
export const METRIC_RANGE_LABELS: Record<ChartRange, string> = {
  '1h': $localize`:@@featureServiceMetrics-range1h:1 hour`,
  '24h': $localize`:@@featureServiceMetrics-range24h:24 hours`,
  '7d': $localize`:@@featureServiceMetrics-range7d:7 days`,
  '30d': $localize`:@@featureServiceMetrics-range30d:30 days`,
  '12m': $localize`:@@featureServiceMetrics-range12m:12 months`,
};
