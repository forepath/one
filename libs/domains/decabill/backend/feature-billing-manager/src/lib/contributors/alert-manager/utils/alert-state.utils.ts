import type {
  AlertAggregation,
  AlertComparator,
  AlertMetricCondition,
} from '@forepath/decabill/backend/util-contributor-host';

import type { AlertRuleState } from '../constants/alert-manager.constants';

export interface AlertStateInput {
  state: AlertRuleState;
  pendingSince: Date | null;
}

export interface AlertStateResult extends AlertStateInput {
  transition: 'fire' | 'resolve' | null;
}

export function compareAlertValue(value: number, comparator: AlertComparator, threshold: number): boolean {
  switch (comparator) {
    case 'gt':
      return value > threshold;
    case 'gte':
      return value >= threshold;
    case 'lt':
      return value < threshold;
    case 'lte':
      return value <= threshold;
  }
}

/** Value of the points; null without points. */
export function aggregatePoints(points: ReadonlyArray<[number, number]>, aggregation: AlertAggregation): number | null {
  if (points.length === 0) return null;

  const values = points.map(([, value]) => value);

  switch (aggregation) {
    case 'last':
      return values[values.length - 1] ?? null;
    case 'max':
      return values.reduce((a, b) => Math.max(a, b));
    case 'min':
      return values.reduce((a, b) => Math.min(a, b));
    case 'avg':
      return values.reduce((a, b) => a + b, 0) / values.length;
  }
}

/**
 * Next state of a metric rule. `value` null: no data in the window, which keeps the state unless the rule asks for an
 * alert. A firing rule ends only when the value is back past the recovery value.
 */
export function nextAlertState(
  current: AlertStateInput,
  condition: AlertMetricCondition,
  value: number | null,
  now: Date,
): AlertStateResult {
  if (value === null && condition.noData !== 'alert') {
    return { ...current, transition: null };
  }

  if (current.state === 'firing') {
    const stillFiring =
      value === null ||
      compareAlertValue(value, condition.comparator, condition.recoveryThreshold ?? condition.threshold);

    return stillFiring
      ? { state: 'firing', pendingSince: null, transition: null }
      : { state: 'ok', pendingSince: null, transition: 'resolve' };
  }

  if (value !== null && !compareAlertValue(value, condition.comparator, condition.threshold)) {
    return { state: 'ok', pendingSince: null, transition: null };
  }

  const since = current.state === 'pending' && current.pendingSince ? current.pendingSince : now;

  return now.getTime() - since.getTime() >= condition.forMinutes * 60_000
    ? { state: 'firing', pendingSince: null, transition: 'fire' }
    : { state: 'pending', pendingSince: since, transition: null };
}
