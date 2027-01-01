import { booleanAttribute, ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import {
  FPC_CHART_SLICE_LABELS,
  FPC_CHART_SLICE_TOOLTIP,
  fpcChart,
  FpcEmptyStateComponent,
} from '@forepath/shared/frontend/ui-components';
import { ThemeService } from '@forepath/shared/frontend/util-theme';
import { type ApexChart, type ApexDataLabels, type ApexTooltip, NgApexchartsModule } from 'ng-apexcharts';

import { chartColors, chartLegend } from '../chart-options/chart-options.utils';
import type { FpcChartFormat, FpcChartLegend, FpcChartSlice } from '../chart-options/chart.types';
import { CHART_HEIGHT, CHART_SPACING, RESPONSIVE } from '../constants/chart-options.constants';
import { FpcEmptyChartComponent } from '../empty-chart/empty-chart.component';

/** Shares of a whole. More than eight slices repeat colours, so a page puts small ones together. */
@Component({
  selector: 'fpc-donut-chart',
  standalone: true,
  imports: [FpcEmptyChartComponent, FpcEmptyStateComponent, NgApexchartsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-donut-chart d-block', '[style.min-height.px]': 'height() + spacing' },
  templateUrl: './donut-chart.component.html',
})
export class FpcDonutChartComponent {
  private readonly theme = inject(ThemeService);

  readonly slices = input.required<readonly FpcChartSlice[]>();
  readonly height = input(CHART_HEIGHT);
  readonly loading = input(false, { transform: booleanAttribute });
  /** Says to screen readers why the chart is empty. */
  readonly emptyText = input.required<string>();
  readonly valueFormat = input<FpcChartFormat>(String);
  readonly legend = input<FpcChartLegend>('bottom');

  protected readonly spacing = CHART_SPACING;
  protected readonly isEmpty = computed(() => this.slices().every(({ value }) => !value));
  protected readonly options = computed(() => {
    const slices = this.slices();
    const format = this.valueFormat();

    return {
      series: slices.map(({ value }) => value),
      chart: fpcChart('donut', this.height()) as ApexChart,
      labels: slices.map(({ label }) => label),
      colors: chartColors(slices, this.theme.isDarkMode()),
      dataLabels: {
        ...FPC_CHART_SLICE_LABELS,
        enabled: true,
        formatter: (percent: number) => `${percent.toFixed(1)}%`,
        style: { ...FPC_CHART_SLICE_LABELS.style, fontSize: '10px' },
      } as ApexDataLabels,
      legend: chartLegend(this.legend()),
      tooltip: {
        ...FPC_CHART_SLICE_TOOLTIP,
        y: {
          formatter: (value: number, { seriesIndex }: { seriesIndex: number }) =>
            slices[seriesIndex]?.tooltip ?? format(value),
        },
      } as ApexTooltip,
      responsive: RESPONSIVE,
    };
  });
}
