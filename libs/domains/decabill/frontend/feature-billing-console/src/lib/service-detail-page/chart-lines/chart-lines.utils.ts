import type { ChartLine, ServiceChartLines } from '@forepath/decabill/frontend/util-contributor-host';
import type { ApexAnnotations } from 'ng-apexcharts';

const LINE_COLORS: Readonly<Record<ChartLine['severity'], string>> = {
  info: 'var(--bs-info)',
  warning: 'var(--bs-warning)',
  danger: 'var(--bs-danger)',
};

export const NO_CHART_LINES: ServiceChartLines = { listMetricLines: () => [], listMeterLines: () => [] };

/** All lines of several contributors. */
export function joinChartLines(all: readonly ServiceChartLines[]): ServiceChartLines {
  return {
    listMetricLines: (source, chart) => all.flatMap((lines) => lines.listMetricLines(source, chart)),
    listMeterLines: (meter) => all.flatMap((lines) => lines.listMeterLines(meter)),
  };
}

export function chartLineAnnotations(lines: readonly ChartLine[]): ApexAnnotations {
  return {
    yaxis: lines.map((entry) => ({
      id: entry.id,
      y: entry.value,
      borderColor: LINE_COLORS[entry.severity],
      strokeDashArray: 4,
      label: {
        text: entry.name,
        position: 'left',
        textAnchor: 'start',
        borderWidth: 0,
        style: { background: 'transparent', color: LINE_COLORS[entry.severity] },
      },
    })),
  };
}

/** Upper end of the axis that keeps a line above all values visible. */
export function maxWithLines(max: number, lines: readonly ChartLine[]): number {
  const highest = Math.max(0, ...lines.map((entry) => entry.value));

  return highest >= max ? highest * 1.1 : max;
}
