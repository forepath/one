import { booleanAttribute, ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import {
  FPC_CHART_AREA_FILL,
  FPC_CHART_LINE_STROKE,
  fpcChart,
  fpcChartCategoryAxis,
  FpcEmptyStateComponent,
} from '@forepath/shared/frontend/ui-components';
import { ThemeService } from '@forepath/shared/frontend/util-theme';
import { type ApexChart, type ApexFill, type ApexStroke, type ApexXAxis, NgApexchartsModule } from 'ng-apexcharts';

import { apexSeries, chartColors, chartLegend, valueAxis, valueTooltip } from '../chart-options/chart-options.utils';
import type { FpcChartFormat, FpcChartLegend, FpcChartSeries } from '../chart-options/chart.types';
import {
  CHART_HEIGHT,
  CHART_SPACING,
  GRID,
  MAX_TICKS,
  NO_DATA_LABELS,
  RESPONSIVE,
} from '../constants/chart-options.constants';
import { FpcEmptyChartComponent } from '../empty-chart/empty-chart.component';

/** Development over time, for one or more series. Without data it draws an empty chart of the same height. */
@Component({
  selector: 'fpc-line-chart',
  standalone: true,
  imports: [FpcEmptyChartComponent, FpcEmptyStateComponent, NgApexchartsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-line-chart d-block', '[style.min-height.px]': 'height() + spacing' },
  templateUrl: './line-chart.component.html',
})
export class FpcLineChartComponent {
  private readonly theme = inject(ThemeService);

  /** The labels below the chart, such as days or months. */
  readonly categories = input.required<readonly string[]>();
  readonly series = input.required<readonly FpcChartSeries[]>();
  /** The space below the lines is filled. */
  readonly area = input(true, { transform: booleanAttribute });
  readonly height = input(CHART_HEIGHT);
  readonly loading = input(false, { transform: booleanAttribute });
  /** Says to screen readers why the chart is empty. */
  readonly emptyText = input.required<string>();
  /** Values in the tooltip. Without it they are counts. */
  readonly valueFormat = input<FpcChartFormat | null>(null);
  /** Shorter values for the axis. */
  readonly axisFormat = input<FpcChartFormat | null>(null);
  /** By default several series have a legend below the chart. */
  readonly legend = input<FpcChartLegend | null>(null);

  protected readonly spacing = CHART_SPACING;
  protected readonly isEmpty = computed(() => this.categories().length === 0 || this.series().length === 0);
  protected readonly options = computed(() => ({
    series: apexSeries(this.series()),
    chart: fpcChart(this.area() ? 'area' : 'line', this.height()) as ApexChart,
    colors: chartColors(this.series(), this.theme.isDarkMode()),
    stroke: FPC_CHART_LINE_STROKE as ApexStroke,
    fill: (this.area() ? FPC_CHART_AREA_FILL : { type: 'solid' }) as ApexFill,
    dataLabels: NO_DATA_LABELS,
    xaxis: fpcChartCategoryAxis(this.categories(), { maxTicks: MAX_TICKS }) as ApexXAxis,
    yaxis: valueAxis(this.axisFormat() ?? this.valueFormat()),
    grid: GRID,
    legend: chartLegend(this.legend() ?? (this.series().length > 1 ? 'bottom' : 'none')),
    tooltip: valueTooltip(this.valueFormat()),
    responsive: RESPONSIVE,
  }));
}
