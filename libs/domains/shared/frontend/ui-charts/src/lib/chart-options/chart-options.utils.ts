import {
  FPC_CHART_LEGEND,
  FPC_CHART_LEGEND_SCROLL,
  fpcChartCategorical,
  fpcChartColor,
  fpcChartCountAxis,
  fpcChartValueAxis,
} from '@forepath/shared/frontend/ui-components';
import type { ApexAxisChartSeries, ApexLegend, ApexTooltip, ApexYAxis } from 'ng-apexcharts';

import type { FpcChartFormat, FpcChartLegend, FpcChartSeries } from './chart.types';

/** One series has the colour of the brand, several have colours that are easy to tell apart. */
export function chartColors(items: readonly { readonly color?: string }[], isDark: boolean): string[] {
  const palette = items.length === 1 ? [fpcChartColor(0)] : fpcChartCategorical(items.length, isDark);

  return items.map(({ color }, index) => color ?? palette[index % palette.length]);
}

export function chartLegend(legend: FpcChartLegend): ApexLegend {
  switch (legend) {
    case 'top':
      return { ...FPC_CHART_LEGEND, position: 'top' };
    case 'bottom':
      return FPC_CHART_LEGEND_SCROLL;
    default:
      return { show: false };
  }
}

/** Values without a format are counts: the axis then only has whole numbers. */
export function valueAxis(format: FpcChartFormat | null): ApexYAxis {
  return format ? fpcChartValueAxis(format) : fpcChartCountAxis();
}

export function valueTooltip(format: FpcChartFormat | null): ApexTooltip {
  return format ? { y: { formatter: (value: number) => (value == null ? '-' : format(value)) } } : {};
}

export function apexSeries(series: readonly FpcChartSeries[]): ApexAxisChartSeries {
  return series.map(({ name, data }) => ({ name, data: [...data] }));
}
