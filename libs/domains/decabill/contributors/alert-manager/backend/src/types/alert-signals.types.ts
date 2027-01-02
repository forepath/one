import type { MetricUnit } from '@forepath/decabill/backend/util-contributor-host';

/** Chart and series of a source that hold a signal. */
export interface AlertSignalSeries {
  charts: readonly string[];
  unit: MetricUnit;
  series: readonly string[];
}
