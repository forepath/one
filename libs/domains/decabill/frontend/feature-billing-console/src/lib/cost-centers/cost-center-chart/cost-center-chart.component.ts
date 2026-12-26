import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { FpcEmptyStateComponent } from '@forepath/shared/frontend/ui-components';
import { NgApexchartsModule } from 'ng-apexcharts';

import type { AccountingDonutChart, AccountingSeriesChart } from '../../accounting/accounting-ui';
import { EmptyChartComponent, type EmptyChartKind } from '../../shared/empty-chart/empty-chart.component';
import type { CostCenterBarChart } from '../cost-centers-ui';

export type CostCenterChartOptions = AccountingSeriesChart | AccountingDonutChart | CostCenterBarChart;

/** One chart panel body: spinner while loading, the chart, or an empty chart. */
@Component({
  selector: 'framework-cost-center-chart',
  standalone: true,
  imports: [EmptyChartComponent, NgApexchartsModule, FpcEmptyStateComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cost-center-chart.component.html',
  // Takes the panel body's free height; notes rendered after the chart stay visible below it.
  host: { class: 'fpc-panel__grow' },
})
export class CostCenterChartComponent {
  readonly chart = input<CostCenterChartOptions | null>(null);
  readonly loading = input(false);
  readonly emptyMessage = input($localize`:@@featureCostCenters-noChartData:No bookings in the selected period.`);

  /** Shape drawn while there is no data (`chart` is null then and cannot tell). */
  readonly emptyKind = input<EmptyChartKind>('series');

  isDonut(chart: CostCenterChartOptions): chart is AccountingDonutChart {
    return 'labels' in chart;
  }
}
