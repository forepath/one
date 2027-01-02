import { booleanAttribute, ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import {
  FPC_CHART_LABEL_STYLE,
  fpcChart,
  fpcChartCategoryAxis,
  FpcEmptyStateComponent,
} from '@forepath/shared/frontend/ui-components';
import { ThemeService } from '@forepath/shared/frontend/util-theme';
import {
  type ApexChart,
  type ApexPlotOptions,
  type ApexXAxis,
  type ApexYAxis,
  NgApexchartsModule,
} from 'ng-apexcharts';

import { apexSeries, chartColors, chartLegend, valueAxis, valueTooltip } from '../chart-options/chart-options.utils';
import type { FpcChartFormat, FpcChartLegend, FpcChartSeries } from '../chart-options/chart.types';
import {
  BAR_AXIS_HEIGHT,
  BAR_ROW_HEIGHT,
  CHART_HEIGHT,
  CHART_SPACING,
  GRID,
  MAX_TICKS,
  MIN_BAR_CHART_HEIGHT,
  NO_DATA_LABELS,
  RESPONSIVE,
} from '../constants/chart-options.constants';
import { FpcEmptyChartComponent } from '../empty-chart/empty-chart.component';

/** Comparison of values. Horizontal bars suit long names and grow with their number. */
@Component({
  selector: 'fpc-bar-chart',
  standalone: true,
  imports: [FpcEmptyChartComponent, FpcEmptyStateComponent, NgApexchartsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-bar-chart d-block', '[style.min-height.px]': 'usedHeight() + spacing' },
  templateUrl: './bar-chart.component.html',
})
export class FpcBarChartComponent {
  private readonly theme = inject(ThemeService);

  readonly categories = input.required<readonly string[]>();
  readonly series = input.required<readonly FpcChartSeries[]>();
  readonly stacked = input(false, { transform: booleanAttribute });
  readonly horizontal = input(false, { transform: booleanAttribute });
  /** By default horizontal bars decide the height. */
  readonly height = input<number | null>(null);
  readonly loading = input(false, { transform: booleanAttribute });
  /** Says to screen readers why the chart is empty. */
  readonly emptyText = input.required<string>();
  /** Values in the tooltip. Without it they are counts. */
  readonly valueFormat = input<FpcChartFormat | null>(null);
  /** Shorter values for the axis. */
  readonly axisFormat = input<FpcChartFormat | null>(null);
  /** By default several series have a legend above the chart. */
  readonly legend = input<FpcChartLegend | null>(null);

  protected readonly spacing = CHART_SPACING;
  protected readonly isEmpty = computed(
    () => this.categories().length === 0 || this.series().every(({ data }) => data.every((value) => !value)),
  );
  protected readonly usedHeight = computed(
    () =>
      this.height() ??
      (this.horizontal() && !this.isEmpty()
        ? Math.max(MIN_BAR_CHART_HEIGHT, BAR_AXIS_HEIGHT + this.categories().length * BAR_ROW_HEIGHT)
        : CHART_HEIGHT),
  );
  protected readonly options = computed(() => {
    const isHorizontal = this.horizontal();
    const axisFormat = this.axisFormat() ?? this.valueFormat();

    return {
      series: apexSeries(this.series()),
      chart: fpcChart('bar', this.usedHeight(), { stacked: this.stacked() }) as ApexChart,
      colors: chartColors(this.series(), this.theme.isDarkMode()),
      plotOptions: {
        bar: isHorizontal
          ? { horizontal: true, barHeight: '70%', borderRadius: 2 }
          : { columnWidth: '55%', borderRadius: 2 },
      } as ApexPlotOptions,
      dataLabels: NO_DATA_LABELS,
      xaxis: (isHorizontal
        ? {
            categories: [...this.categories()],
            labels: {
              style: FPC_CHART_LABEL_STYLE,
              formatter: (value: string) => (axisFormat ? axisFormat(Number(value)) : value),
            },
          }
        : fpcChartCategoryAxis(this.categories(), { maxTicks: MAX_TICKS })) as ApexXAxis,
      yaxis: (isHorizontal
        ? { labels: { style: FPC_CHART_LABEL_STYLE, maxWidth: 180 } }
        : valueAxis(axisFormat)) as ApexYAxis,
      grid: GRID,
      legend: chartLegend(this.legend() ?? (this.series().length > 1 ? 'top' : 'none')),
      tooltip: valueTooltip(this.valueFormat()),
      responsive: RESPONSIVE,
    };
  });
}
