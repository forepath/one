import {
  listPeriodSeriesKeys,
  type ProjectStatisticsGroupBy,
  type ProjectStatisticsSeriesPoint,
  type ProjectsStatisticsResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  billingLocale,
  DEFAULT_BILLING_CURRENCY,
  formatBillingMoney,
} from '@forepath/decabill/frontend/ui-billing-format';
import {
  fpcChart,
  fpcChartCountAxis,
  fpcChartValueAxis,
  fpcFormatMoney,
} from '@forepath/shared/frontend/ui-components';
import type { ApexAxisChartSeries, ApexChart, ApexTooltip, ApexYAxis } from 'ng-apexcharts';

import { accountingMonthLabel, accountingSeriesChart, type AccountingSeriesChart } from '../accounting/accounting-ui';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Buckets of the activity chart for a period: days up to two months, weeks up to half a year, else months. */
export function projectsStatisticsGroupBy(from: string, to: string): ProjectStatisticsGroupBy {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);

  if (!Number.isFinite(start) || !Number.isFinite(end)) return 'month';

  const days = Math.round((end - start) / DAY_MS) + 1;

  if (days <= 62) return 'day';

  return days <= 190 ? 'week' : 'month';
}

/** Hours with one decimal (chart values). */
export function projectsHours(minutes: number | null | undefined): number {
  return Math.round(((Number(minutes) || 0) / 60) * 10) / 10;
}

function emptyPoint(period: string): ProjectStatisticsSeriesPoint {
  return {
    period,
    workMinutes: 0,
    travelMinutes: 0,
    billedWorkMinutes: 0,
    unbilledWorkMinutes: 0,
    revenueNet: 0,
    costNet: 0,
    cumulativeMarginNet: null,
  };
}

/** Series without gaps (days and months; weeks are taken as they come). */
export function projectsSeriesPoints(stats: ProjectsStatisticsResponse | null): ProjectStatisticsSeriesPoint[] {
  const points = stats?.series ?? [];
  const groupBy = stats?.groupBy;

  if (!stats || !groupBy || groupBy === 'week') return points;

  const byPeriod = new Map(points.map((point) => [point.period, point]));
  const keys = listPeriodSeriesKeys(stats.from.slice(0, 10), stats.to.slice(0, 10), groupBy).map((key) =>
    groupBy === 'month' ? key.slice(0, 7) : key,
  );

  return keys.length === 0 ? points : keys.map((key) => byPeriod.get(key) ?? emptyPoint(key));
}

export function projectsPeriodLabel(period: string, groupBy: ProjectStatisticsGroupBy): string {
  if (groupBy === 'month') return accountingMonthLabel(period);

  const [y, m, d] = period.split('-').map(Number);

  if (!y || !m || !d) return period;

  return new Intl.DateTimeFormat(billingLocale(), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(y, m - 1, d)),
  );
}

/**
 * "Project activity over time": work and travel hours as columns (left axis), revenue and (admins) internal cost as
 * lines (right axis, functional currency). Null without buckets or without any activity.
 */
export function projectsActivityChart(stats: ProjectsStatisticsResponse | null): AccountingSeriesChart | null {
  const points = projectsSeriesPoints(stats);

  if (!stats || points.length === 0) return null;

  const withCost = stats.costs !== null;
  const empty = points.every(
    (p) => !p.workMinutes && !p.travelMinutes && !p.revenueNet && (!withCost || !(p.costNet ?? 0)),
  );

  if (empty) return null;

  const currency = stats.currency || DEFAULT_BILLING_CURRENCY;
  const categories = points.map((p) => projectsPeriodLabel(p.period, stats.groupBy));
  const base = accountingSeriesChart('line', categories, [], { money: true, currency, height: 260 });

  if (!base) return null;

  const workName = $localize`:@@featureAdminProjects-statsWorkHours:Work hours`;
  const travelName = $localize`:@@featureAdminProjects-statsTravelHours:Travel hours`;
  const revenueName = $localize`:@@featureAdminProjects-statsRevenue:Revenue (net)`;
  const costName = $localize`:@@featureAdminProjects-statsCost:Internal cost (net)`;
  const series = [
    { name: workName, type: 'column', data: points.map((p) => projectsHours(p.workMinutes)) },
    { name: travelName, type: 'column', data: points.map((p) => projectsHours(p.travelMinutes)) },
    { name: revenueName, type: 'line', data: points.map((p) => p.revenueNet) },
    ...(withCost ? [{ name: costName, type: 'line', data: points.map((p) => p.costNet ?? 0) }] : []),
  ];
  const hoursAxis = { ...fpcChartCountAxis(), seriesName: [workName, travelName] };
  const moneyAxis = {
    ...fpcChartValueAxis((value) => fpcFormatMoney(value, currency, billingLocale(), { compact: true })),
    opposite: true,
    seriesName: withCost ? [revenueName, costName] : [revenueName],
  };

  return {
    ...base,
    series: series as ApexAxisChartSeries,
    chart: fpcChart('line', 260) as ApexChart,
    colors: ['var(--bs-primary)', 'var(--bs-info)', 'var(--bs-success)', 'var(--bs-danger)'],
    // Two axes (hours, money): ng-apexcharts takes an array here; the shared chart type names one axis.
    yaxis: [hoursAxis, moneyAxis] as unknown as ApexYAxis,
    tooltip: {
      shared: true,
      intersect: false,
      y: {
        formatter: (value: number, options?: { seriesIndex?: number }) =>
          (options?.seriesIndex ?? 0) < 2
            ? `${new Intl.NumberFormat(billingLocale(), { maximumFractionDigits: 1 }).format(value)} h`
            : formatBillingMoney(value, currency),
      },
    } as ApexTooltip,
  };
}
