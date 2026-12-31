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

/** `series`: axes and grid of a bar / line / area chart; `donut`: a neutral ring. */
export type EmptyChartKind = 'series' | 'donut';

const EMPTY_BUCKETS = 6;

/**
 * Chart without data: shows the shape of the chart that will appear here instead of a sentence. Purely visual; the
 * message is announced to screen readers.
 */
@Component({
  selector: 'framework-empty-chart',
  standalone: true,
  imports: [NgApexchartsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  // ApexCharts draws asynchronously: the height (plus its spacing) is reserved so that nothing below moves.
  host: { class: 'd-block', 'data-testid': 'empty-chart', '[style.min-height.px]': 'height() + 15' },
  templateUrl: './empty-chart.component.html',
})
export class EmptyChartComponent {
  readonly kind = input<EmptyChartKind>('series');
  readonly message = input('');
  readonly height = input(240);

  readonly chart = computed(
    () =>
      ({
        ...fpcChart(this.kind() === 'donut' ? 'donut' : 'bar', this.height()),
        animations: { enabled: false },
      }) as ApexChart,
  );
  readonly series: ApexAxisChartSeries = [{ name: '', data: Array.from({ length: EMPTY_BUCKETS }, () => 0) }];
  readonly plotOptions: ApexPlotOptions = { bar: { columnWidth: '55%' } };
  readonly xaxis = {
    ...FPC_CHART_AXIS,
    categories: Array.from({ length: EMPTY_BUCKETS }, () => ''),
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
