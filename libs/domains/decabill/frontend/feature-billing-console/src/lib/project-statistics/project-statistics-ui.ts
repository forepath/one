import type {
  ProjectStatisticsGroupBy,
  ProjectStatisticsResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { billingLocale } from '@forepath/decabill/frontend/ui-billing-format';
import type { ApexAxisChartSeries, ApexTooltip } from 'ng-apexcharts';

import { accountingMonthLabel, accountingSeriesChart } from '../accounting/accounting-ui';
import { formatProjectMinutes } from '../billing-status-labels';

/** Today as `YYYY-MM-DD` (local date, like the date inputs). */
export function projectStatisticsToday(today = new Date()): string {
  return toDateInput(today);
}

/** Default start of the range: the first day of the month eleven months back (the last 12 months, as the API). */
export function projectStatisticsDefaultFrom(today = new Date()): string {
  return toDateInput(new Date(today.getFullYear(), today.getMonth() - 11, 1));
}

function toDateInput(date: Date): string {
  const pad = (value: number): string => value.toString().padStart(2, '0');

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Bucket label of a series point: month (`Oct 2026`) or the day / Monday of the week (`Oct 5, 2026`). */
export function projectStatisticsPeriodLabel(period: string, groupBy: ProjectStatisticsGroupBy): string {
  if (groupBy === 'month') return accountingMonthLabel(period);

  const [y, m, d] = period.split('-').map(Number);

  if (!y || !m || !d) return period;

  // Calendar day of the bucket (UTC, so no time zone shifts it to the day before).
  return new Intl.DateTimeFormat(billingLocale(), { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

/** Percentage with at most one decimal (`42.5%`); `-` when unknown. */
export function formatProjectStatisticsPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';

  return new Intl.NumberFormat(billingLocale(), { style: 'percent', maximumFractionDigits: 1 }).format(value / 100);
}

/** Minutes as hours with two decimals for the chart axis (the tooltip shows `1h 30m`). */
function toHours(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

const WORK = () => $localize`:@@featureProjectStatistics-chartWork:Work`;
const TRAVEL = () => $localize`:@@featureProjectStatistics-chartTravel:Travel`;
const REVENUE = () => $localize`:@@featureProjectStatistics-chartRevenue:Revenue (net)`;
const COST = () => $localize`:@@featureProjectStatistics-chartCost:Internal cost`;
const MARGIN = () => $localize`:@@featureProjectStatistics-chartCumulativeMargin:Cumulative margin`;

/** Hours per bucket: work and travel stacked. */
export function projectHoursChart(stats: ProjectStatisticsResponse | null) {
  const series = stats?.series ?? [];

  if (!stats || series.every((point) => point.workMinutes === 0 && point.travelMinutes === 0)) return null;

  const chart = accountingSeriesChart(
    'bar',
    series.map((point) => projectStatisticsPeriodLabel(point.period, stats.groupBy)),
    [
      { name: WORK(), data: series.map((point) => toHours(point.workMinutes)) },
      { name: TRAVEL(), data: series.map((point) => toHours(point.travelMinutes)) },
    ],
    { stacked: true, colors: ['var(--bs-primary)', 'var(--bs-info)'] },
  );

  if (!chart) return null;

  return {
    ...chart,
    tooltip: { y: { formatter: (value: number) => formatProjectMinutes(value * 60) } } as ApexTooltip,
  };
}

/**
 * Revenue per bucket; with internal costs (admins) revenue and cost as columns and the cumulative margin as a line.
 */
export function projectRevenueChart(stats: ProjectStatisticsResponse | null) {
  const series = stats?.series ?? [];

  if (!stats || series.length === 0) return null;

  const withCosts = stats.costs !== null && series.every((point) => point.costNet !== null);

  if (series.every((point) => point.revenueNet === 0 && (!withCosts || !point.costNet))) return null;

  const categories = series.map((point) => projectStatisticsPeriodLabel(point.period, stats.groupBy));

  if (!withCosts) {
    return accountingSeriesChart('bar', categories, [{ name: REVENUE(), data: series.map((p) => p.revenueNet) }], {
      money: true,
      currency: stats.currency,
      colors: ['var(--bs-primary)'],
    });
  }

  const chart = accountingSeriesChart(
    'line',
    categories,
    [
      { name: REVENUE(), data: series.map((p) => p.revenueNet) },
      { name: COST(), data: series.map((p) => p.costNet ?? 0) },
      { name: MARGIN(), data: series.map((p) => p.cumulativeMarginNet ?? 0) },
    ],
    { money: true, currency: stats.currency, colors: ['var(--bs-primary)', 'var(--bs-danger)', 'var(--bs-success)'] },
  );

  if (!chart) return null;

  // Mixed chart: revenue and cost as columns, the cumulative margin as a line.
  const types = ['column', 'column', 'line'];

  return {
    ...chart,
    series: chart.series.map((entry, index) => ({ ...entry, type: types[index] })) as ApexAxisChartSeries,
  };
}
