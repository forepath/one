import { BILLING_CHART_RESPONSIVE } from '@forepath/decabill/frontend/ui-billing-format';
import { formatBytes } from '@forepath/decabill/frontend/ui-server-resources';
import {
  FPC_CHART_AREA_FILL,
  FPC_CHART_AXIS,
  FPC_CHART_GRID,
  FPC_CHART_LABEL_STYLE,
  FPC_CHART_LINE_STROKE,
  fpcChart,
  fpcChartColor,
} from '@forepath/shared/frontend/ui-components';
import type { ApexChart, ApexFill, ApexStroke, ApexTooltip, ApexXAxis } from 'ng-apexcharts';

import { STATS_CHART_HEIGHT } from '../constants/container-manager.constants';
import type { ContainerStatsChart } from '../types/container-manager-tab.types';
import type { ContainerManagerStatsHistoryPoint } from '../types/container-manager.types';

/** History of the processor; `null` without measurements. */
export function buildCpuChart(
  points: readonly ContainerManagerStatsHistoryPoint[],
  name: string,
): ContainerStatsChart | null {
  if (points.length === 0) return null;

  return buildChart(
    name,
    points.map(({ timestamp, cpuPercent }) => ({ x: Date.parse(timestamp), y: cpuPercent ?? 0 })),
    0,
    100,
    (value) => `${value.toFixed(0)}%`,
  );
}

/** History of the memory; `null` without measurements. */
export function buildMemoryChart(
  points: readonly ContainerManagerStatsHistoryPoint[],
  name: string,
): ContainerStatsChart | null {
  const max = Math.max(
    0,
    ...points.flatMap(({ memoryUsageBytes, memoryLimitBytes }) => [memoryUsageBytes ?? 0, memoryLimitBytes ?? 0]),
  );

  if (max <= 0) return null;

  return buildChart(
    name,
    points.map(({ timestamp, memoryUsageBytes }) => ({ x: Date.parse(timestamp), y: memoryUsageBytes ?? 0 })),
    1,
    max,
    (value) => formatBytes(value),
    { y: { formatter: (value: number) => formatBytes(value) } },
  );
}

function buildChart(
  name: string,
  data: Array<{ x: number; y: number }>,
  color: number,
  max: number,
  formatter: (value: number) => string,
  tooltip?: ApexTooltip,
): ContainerStatsChart {
  return {
    series: [{ name, data }],
    chart: fpcChart('area', STATS_CHART_HEIGHT) as ApexChart,
    colors: [fpcChartColor(color)],
    stroke: FPC_CHART_LINE_STROKE as ApexStroke,
    fill: FPC_CHART_AREA_FILL as ApexFill,
    dataLabels: { enabled: false },
    // Ranges of up to 30 days: dates instead of times on long ones.
    xaxis: {
      type: 'datetime',
      labels: { datetimeUTC: false, style: FPC_CHART_LABEL_STYLE },
      ...FPC_CHART_AXIS,
    } as ApexXAxis,
    yaxis: { min: 0, max, labels: { style: FPC_CHART_LABEL_STYLE, formatter } },
    grid: FPC_CHART_GRID,
    legend: { show: false },
    responsive: BILLING_CHART_RESPONSIVE,
    tooltip,
  };
}
