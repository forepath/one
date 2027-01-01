import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import {
  FPC_CHART_AXIS,
  FPC_CHART_GRID,
  FPC_CHART_LABEL_STYLE,
  fpcChart,
} from '@forepath/shared/frontend/ui-components';
import {
  NgApexchartsModule,
  type ApexAxisChartSeries,
  type ApexChart,
  type ApexPlotOptions,
  type ApexStates,
  type ApexXAxis,
  type ApexYAxis,
} from 'ng-apexcharts';

import { CHART_HEIGHT, CHART_SPACING, EMPTY_CHART_CATEGORIES } from '../constants/chart-options.constants';

/** `series`: axes and grid of a bar / line / area chart; `donut`: a neutral ring. */
export type FpcEmptyChartKind = 'series' | 'donut';

/**
 * Chart without data: shows the shape of the chart that will appear here instead of a sentence. Purely visual; the
 * message is announced to screen readers.
 */
@Component({
  selector: 'fpc-empty-chart',
  standalone: true,
  imports: [NgApexchartsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // ApexCharts draws asynchronously: the height (plus its spacing) is reserved so that nothing below moves.
  host: { class: 'd-block', 'data-testid': 'empty-chart', '[style.min-height.px]': 'height() + spacing' },
  templateUrl: './empty-chart.component.html',
})
export class FpcEmptyChartComponent {
  readonly kind = input<FpcEmptyChartKind>('series');
  readonly message = input('');
  readonly height = input(CHART_HEIGHT);

  protected readonly spacing = CHART_SPACING;
  readonly chart = computed(
    () =>
      ({
        ...fpcChart(this.kind() === 'donut' ? 'donut' : 'bar', this.height()),
        animations: { enabled: false },
      }) as ApexChart,
  );
  readonly series: ApexAxisChartSeries = [{ name: '', data: Array.from({ length: EMPTY_CHART_CATEGORIES }, () => 0) }];
  readonly plotOptions: ApexPlotOptions = { bar: { columnWidth: '55%' } };
  readonly xaxis = {
    ...FPC_CHART_AXIS,
    categories: Array.from({ length: EMPTY_CHART_CATEGORIES }, () => ''),
    labels: { show: false },
  } as ApexXAxis;
  /** Only the zero line is labelled: other values would be made up. */
  readonly yaxis = {
    min: 0,
    max: 4,
    tickAmount: 4,
    labels: { style: FPC_CHART_LABEL_STYLE, formatter: (value: number) => (value === 0 ? '0' : '') },
  } as ApexYAxis;
  readonly grid = FPC_CHART_GRID;
  readonly states: ApexStates = { hover: { filter: { type: 'none' } }, active: { filter: { type: 'none' } } };
}
