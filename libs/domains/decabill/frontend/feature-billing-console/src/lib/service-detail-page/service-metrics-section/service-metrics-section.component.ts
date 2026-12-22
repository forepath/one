import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Input,
  OnChanges,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ServiceMetricsService,
  type MetricChart,
  type MetricRange,
  type ServiceMetricsResponse,
  type ServiceMetricsSource,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcBadgeComponent,
  FPC_CHART_AXIS,
  FPC_CHART_LABEL_STYLE,
  FPC_CHART_LINE_STROKE,
  FpcAlertComponent,
  FpcEmptyStateComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcSpinnerComponent,
  fpcChart,
  fpcChartColors,
} from '@forepath/shared/frontend/ui-components';
import type {
  ApexAxisChartSeries,
  ApexChart,
  ApexDataLabels,
  ApexLegend,
  ApexStroke,
  ApexTooltip,
  ApexXAxis,
  ApexYAxis,
} from 'ng-apexcharts';
import { NgApexchartsModule } from 'ng-apexcharts';
import type { Subscription } from 'rxjs';

import { BILLING_CHART_RESPONSIVE } from '../../billing-chart';
import { MetricRangeSelectorComponent } from '../../shared/metric-range-selector/metric-range-selector.component';

import { formatMetricValue } from './service-metrics.format';

export interface RenderedMetricChart {
  key: string;
  title: string;
  series: ApexAxisChartSeries;
  chart: ApexChart;
  colors: string[];
  stroke: ApexStroke;
  dataLabels: ApexDataLabels;
  xaxis: ApexXAxis;
  yaxis: ApexYAxis;
  tooltip: ApexTooltip;
  legend: ApexLegend;
}

/** ApexCharts options of one standard metric chart (datetime axis, unit-aware labels). Exported for tests. */
export function renderMetricChart(chart: MetricChart): RenderedMetricChart {
  const format = (value: number) => formatMetricValue(chart.unit, value);

  return {
    key: chart.key,
    title: chart.title,
    series: chart.series.map((s) => ({ name: s.label, data: s.points.map(([x, y]) => ({ x, y })) })),
    chart: { ...(fpcChart('line', 220) as ApexChart), animations: { enabled: false } },
    colors: fpcChartColors(chart.series.length),
    stroke: FPC_CHART_LINE_STROKE as ApexStroke,
    dataLabels: { enabled: false },
    xaxis: {
      type: 'datetime',
      labels: { datetimeUTC: false, style: FPC_CHART_LABEL_STYLE },
      ...FPC_CHART_AXIS,
    } as ApexXAxis,
    yaxis: {
      min: 0,
      ...(chart.unit === 'percent' ? { max: (max: number) => Math.max(100, Math.ceil(max)) } : {}),
      labels: { style: FPC_CHART_LABEL_STYLE, formatter: format },
    } as ApexYAxis,
    tooltip: { x: { format: 'dd MMM HH:mm' }, y: { formatter: format } },
    legend: { show: chart.series.length > 1, position: 'bottom' },
  };
}

/**
 * Monitoring section of the service Details tab: the standard metric charts of the provider and of every active
 * add-on that delivers metrics, with one range selector. Sources that fail show "not available" (never an error page).
 */
@Component({
  selector: 'framework-service-metrics-section',
  standalone: true,
  imports: [
    CommonModule,
    NgApexchartsModule,
    FpcBadgeComponent,
    FpcAlertComponent,
    FpcEmptyStateComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcSpinnerComponent,
    MetricRangeSelectorComponent,
  ],
  templateUrl: './service-metrics-section.component.html',
  styleUrl: './service-metrics-section.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ServiceMetricsSectionComponent implements OnChanges {
  @Input({ required: true }) subscriptionId!: string;
  @Input({ required: true }) itemId!: string;
  @Input() adminMode = false;

  private readonly service = inject(ServiceMetricsService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;

  readonly responsive = BILLING_CHART_RESPONSIVE;
  readonly range = signal<MetricRange>('24h');
  readonly data = signal<ServiceMetricsResponse | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  ngOnChanges(): void {
    this.load();
  }

  setRange(range: MetricRange): void {
    if (range !== this.range()) {
      this.range.set(range);
      this.load();
    }
  }

  load(): void {
    this.request?.unsubscribe();
    this.loading.set(true);
    this.error.set(null);
    this.request = this.service
      .getMetrics(this.subscriptionId, this.itemId, this.range(), this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (data) => {
          this.data.set(data);
          this.loading.set(false);
        },
        error: () => {
          this.loading.set(false);
          this.error.set($localize`:@@featureServiceMetrics-loadFailed:Metrics could not be loaded.`);
        },
      });
  }

  /** Sources without charts: unavailable or no data in the range (shown as one-line notes). */
  readonly notes = computed<ServiceMetricsSource[]>(() =>
    (this.data()?.sources ?? []).filter((source) => source.status === 'unavailable' || source.charts.length === 0),
  );

  /**
   * Every chart of every source in one continuous two-column grid (all half width); a source badge in front of the
   * title keeps equal charts of different sources (two CPU charts) distinguishable.
   */
  readonly gridCharts = computed<Array<RenderedMetricChart & { trackKey: string; sourceLabel: string }>>(() =>
    (this.data()?.sources ?? [])
      .filter((source) => source.status === 'ok')
      .flatMap((source) =>
        source.charts.map((chart) => ({
          ...renderMetricChart(chart),
          sourceLabel: this.sourceLabel(source),
          trackKey: `${source.sourceType}-${source.sourceKey}-${chart.key}`,
        })),
      ),
  );

  /**
   * Badge / note label of a source: the provider's base metrics are the service's own ("Service", not the provider
   * implementation such as "Hetzner Cloud-Init"); node agent and add-ons keep their name.
   */
  sourceLabel(source: ServiceMetricsSource): string {
    return source.sourceType === 'provider' ? this.serviceSourceLabel : source.title;
  }

  private readonly serviceSourceLabel = $localize`:@@featureServiceMetrics-sourceService:Service`;
}
