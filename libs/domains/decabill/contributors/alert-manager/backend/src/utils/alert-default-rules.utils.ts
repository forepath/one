import type { AlertMetricCondition, AlertSignal } from '@forepath/decabill/backend/util-contributor-host';

/** Threshold on a signal of the server. Averages over a quarter of an hour that last ten minutes, unless it says otherwise. */
export function alertAbove(
  signal: AlertSignal,
  threshold: number,
  recoveryThreshold: number,
  options: Partial<Pick<AlertMetricCondition, 'aggregation' | 'windowMinutes' | 'forMinutes'>> = {},
): AlertMetricCondition {
  return {
    type: 'metric',
    dataset: { kind: 'signal', signal },
    aggregation: 'avg',
    windowMinutes: 15,
    comparator: 'gt',
    threshold,
    recoveryThreshold,
    forMinutes: 10,
    noData: 'ignore',
    ...options,
  };
}
