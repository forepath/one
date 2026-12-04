import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FpcEmptyStateComponent } from '@forepath/shared/frontend/ui-components';
import { NgApexchartsModule } from 'ng-apexcharts';

import type { AccountingDonutChart, AccountingSeriesChart } from '../accounting/accounting-ui';

import type { CostCenterBarChart } from './cost-centers-ui';

export type CostCenterChartOptions = AccountingSeriesChart | AccountingDonutChart | CostCenterBarChart;

/** One chart panel body: spinner while loading, the chart, or an empty state. */
@Component({
  selector: 'framework-cost-center-chart',
  standalone: true,
  imports: [NgApexchartsModule, FpcEmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (loading()) {
      <fpc-empty-state size="sm" loading />
    } @else if (chart(); as c) {
      @if (isDonut(c)) {
        <apx-chart
          [series]="c.series"
          [chart]="c.chart"
          [labels]="c.labels"
          [colors]="c.colors"
          [dataLabels]="c.dataLabels"
          [legend]="c.legend"
          [tooltip]="c.tooltip"
          [responsive]="c.responsive"
        ></apx-chart>
      } @else {
        <apx-chart
          [series]="c.series"
          [chart]="c.chart"
          [colors]="c.colors"
          [plotOptions]="c.plotOptions"
          [dataLabels]="c.dataLabels"
          [legend]="c.legend"
          [xaxis]="c.xaxis"
          [yaxis]="c.yaxis"
          [grid]="c.grid"
          [tooltip]="c.tooltip"
          [responsive]="c.responsive"
        ></apx-chart>
      }
    } @else {
      <fpc-empty-state size="sm" [message]="emptyMessage()" />
    }
  `,
})
export class CostCenterChartComponent {
  readonly chart = input<CostCenterChartOptions | null>(null);
  readonly loading = input(false);
  readonly emptyMessage = input($localize`:@@featureCostCenters-noChartData:No bookings in the selected period.`);

  isDonut(chart: CostCenterChartOptions): chart is AccountingDonutChart {
    return 'labels' in chart;
  }
}
