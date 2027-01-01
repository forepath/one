import {
  createDefaultMeterHistoryFilters,
  type MeterHistoryFilters,
} from '@forepath/decabill/frontend/data-access-billing-console';

import type { ChartRange } from '../../shared/metric-range-selector/metric-range-selector.component';

/** Meter values are kept per day or month: no hourly ranges. */
export type UsageMeterRange = Extract<ChartRange, '7d' | '30d' | '12m'>;

export const USAGE_METER_RANGES: readonly UsageMeterRange[] = ['7d', '30d', '12m'];

const DAY_MS = 24 * 60 * 60 * 1000;
const isoDate = (time: number) => new Date(time).toISOString().slice(0, 10);

/** History request of a range that ends today; 30 days is what the page loads first. */
export function usageMeterFilters(range: UsageMeterRange, now = new Date()): MeterHistoryFilters {
  const to = isoDate(now.getTime());

  switch (range) {
    case '7d':
      return { from: isoDate(now.getTime() - 7 * DAY_MS), to, groupBy: 'day' };
    case '12m':
      return { from: isoDate(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1)), to, groupBy: 'month' };
    default:
      return createDefaultMeterHistoryFilters();
  }
}

/** Range of the applied history request, so the selection survives switching the service tabs. */
export function usageMeterRangeOf({ from, to, groupBy }: MeterHistoryFilters): UsageMeterRange {
  if (groupBy === 'month') {
    return '12m';
  }

  return Date.parse(to) - Date.parse(from) <= 7 * DAY_MS ? '7d' : '30d';
}
