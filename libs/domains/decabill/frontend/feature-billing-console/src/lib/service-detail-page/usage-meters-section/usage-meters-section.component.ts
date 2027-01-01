import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  createDefaultMeterHistoryFilters,
  fillPeriodSeriesPoints,
  ServiceDetailFacade,
  type MeterHistorySeries,
  type SubscriptionMeterHistory,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FPC_CHART_AREA_FILL,
  FPC_CHART_GRID,
  FPC_CHART_LABEL_STYLE,
  FPC_CHART_LINE_STROKE,
  FpcBadgeComponent,
  fpcChart,
  fpcChartColors,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';
import type { ApexAxisChartSeries, ApexChart, ApexDataLabels, ApexFill, ApexStroke, ApexXAxis } from 'ng-apexcharts';
import { NgApexchartsModule } from 'ng-apexcharts';

import { BILLING_CHART_RESPONSIVE, billingChartTimeAxis } from '../../billing-chart';
import { MetricRangeSelectorComponent } from '../../shared/metric-range-selector/metric-range-selector.component';

import { USAGE_METER_RANGES, usageMeterFilters, usageMeterRangeOf, type UsageMeterRange } from './usage-meters-range';

/**
 * Usage meters of the service Details tab: one chart per attached meter, in the grid of the Monitoring section. Totals
 * and charges are listed with the subscription.
 */
@Component({
  selector: 'framework-usage-meters-section',
  standalone: true,
  imports: [
    NgApexchartsModule,
    FpcBadgeComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcSpinnerComponent,
    MetricRangeSelectorComponent,
  ],
  providers: [DatePipe],
  templateUrl: './usage-meters-section.component.html',
  styleUrl: './usage-meters-section.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsageMetersSectionComponent {
  readonly history = input.required<SubscriptionMeterHistory>();
  readonly adminMode = input(false);

  private readonly facade = inject(ServiceDetailFacade);
  private readonly datePipe = inject(DatePipe);

  readonly ranges = USAGE_METER_RANGES;
  readonly loading = toSignal(this.facade.loadingHistory$, { initialValue: false });
  private readonly filters = toSignal(this.facade.filters$, { initialValue: createDefaultMeterHistoryFilters() });
  readonly range = computed(() => usageMeterRangeOf(this.filters()));

  readonly charts = computed(() => {
    const history = this.history();

    return history.meters.map((meter) => this.chartOf(meter, history));
  });

  private readonly serviceSourceLabel = $localize`:@@featureServiceMetrics-sourceService:Service`;

  setRange(range: UsageMeterRange): void {
    this.facade.applyHistoryFilters(usageMeterFilters(range), this.adminMode());
  }

  private chartOf(meter: MeterHistorySeries, { from, to, groupBy }: SubscriptionMeterHistory) {
    const points = fillPeriodSeriesPoints(meter.series, from, to, groupBy, (period) => ({ period, value: 0 }));
    const dateFormat = groupBy === 'month' ? 'MMM y' : 'MMM d';
    const unitSuffix = meter.unitLabel ? ` ${meter.unitLabel}` : '';

    return {
      trackKey: `${meter.meterId}-${meter.attachmentType}-${meter.addonId ?? ''}`,
      title: meter.name,
      sourceLabel: meter.addonName ?? this.serviceSourceLabel,
      series: [{ name: meter.name, data: points.map((point) => point.value) }] as ApexAxisChartSeries,
      chart: fpcChart('area', 220) as ApexChart,
      colors: fpcChartColors(1),
      stroke: FPC_CHART_LINE_STROKE as ApexStroke,
      fill: FPC_CHART_AREA_FILL as ApexFill,
      dataLabels: { enabled: false } as ApexDataLabels,
      xaxis: billingChartTimeAxis(
        points.map((point) => this.datePipe.transform(point.period, dateFormat) ?? point.period),
      ) as ApexXAxis,
      yaxis: {
        min: 0,
        labels: { style: FPC_CHART_LABEL_STYLE, formatter: (value: number) => `${value}${unitSuffix}` },
      },
      grid: FPC_CHART_GRID,
      responsive: BILLING_CHART_RESPONSIVE,
    };
  }
}
