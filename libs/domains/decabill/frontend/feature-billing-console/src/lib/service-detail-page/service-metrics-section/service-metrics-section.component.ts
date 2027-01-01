import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  Input,
  LOCALE_ID,
  OnChanges,
  computed,
  inject,
  output,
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
import { BILLING_CHART_RESPONSIVE } from '@forepath/decabill/frontend/ui-billing-format';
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
  ApexAnnotations,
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

import { EmptyChartComponent } from '../../shared/empty-chart/empty-chart.component';
import { MetricRangeSelectorComponent } from '../../shared/metric-range-selector/metric-range-selector.component';
import { AlertThresholdsService } from '../alert-thresholds/alert-thresholds.service';
import {
  maxWithLines,
  metricThresholdLines,
  thresholdAnnotations,
  type AlertThreshold,
  type ThresholdLine,
} from '../alert-thresholds/alert-thresholds.utils';

import { formatMetricValue } from './service-metrics.format';

/** Plot height of a metric chart; the stylesheet reserves it (plus ApexCharts' own spacing) before it is drawn. */
const CHART_HEIGHT = 220;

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
  /** Thresholds of the Alerts add-on. */
  annotations: ApexAnnotations;
  /** No sample in the time range yet: axes and legend only. */
  empty: boolean;
}

/**
 * ApexCharts options of one standard metric chart (datetime axis, unit-aware labels). A chart without any sample keeps
 * its axes over the whole time range, so users see what will be reported here. Exported for tests.
 */
export function renderMetricChart(
  chart: MetricChart,
  window?: Pick<ServiceMetricsResponse, 'from' | 'to'>,
  thresholds: readonly ThresholdLine[] = [],
): RenderedMetricChart {
  const empty = chart.series.every((s) => s.points.length === 0);
  const min = window ? Date.parse(window.from) : NaN;
  const max = window ? Date.parse(window.to) : NaN;
  const range = empty && Number.isFinite(min) && Number.isFinite(max) ? { min, max } : null;
  const format = (value: number) => formatMetricValue(chart.unit, value);

  return {
    key: chart.key,
    title: chart.title,
    series: chart.series.map((s) => ({
      name: s.label,
      // Without samples ApexCharts only draws the axes when there are (empty) points to span them.
      data: range
        ? [
            { x: range.min, y: null },
            { x: range.max, y: null },
          ]
        : s.points.map(([x, y]) => ({ x, y })),
    })) as ApexAxisChartSeries,
    empty,
    chart: { ...(fpcChart('line', CHART_HEIGHT) as ApexChart), animations: { enabled: false } },
    colors: fpcChartColors(chart.series.length),
    stroke: FPC_CHART_LINE_STROKE as ApexStroke,
    dataLabels: { enabled: false },
    xaxis: {
      type: 'datetime',
      ...(range ?? {}),
      labels: { datetimeUTC: false, style: FPC_CHART_LABEL_STYLE },
      ...FPC_CHART_AXIS,
    } as ApexXAxis,
    yaxis: {
      min: 0,
      ...(chart.unit === 'percent'
        ? { max: empty ? 100 : (max: number) => Math.max(100, Math.ceil(max)) }
        : empty
          ? { max: 4, tickAmount: 4 }
          : thresholds.length > 0
            ? { max: (max: number) => maxWithLines(max, thresholds) }
            : {}),
      labels: {
        style: FPC_CHART_LABEL_STYLE,
        // Only the zero line is labelled without data: other values would be made up.
        formatter: empty && chart.unit !== 'percent' ? (value: number) => (value === 0 ? format(0) : '') : format,
      },
    } as ApexYAxis,
    tooltip: { enabled: !empty, x: { format: 'dd MMM HH:mm' }, y: { formatter: format } },
    legend: { show: chart.series.length > 1, position: 'bottom' },
    // The axis of an empty chart is made up, so a line would have no meaning there.
    annotations: thresholdAnnotations(empty && chart.unit !== 'percent' ? [] : thresholds),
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
    EmptyChartComponent,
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

  /** A request finished (also a failed one): the section has its final height. */
  readonly settled = output<void>();

  private readonly service = inject(ServiceMetricsService);
  private readonly destroyRef = inject(DestroyRef);
  private request?: Subscription;
  private thresholdRequest?: Subscription;
  private readonly thresholdService = inject(AlertThresholdsService);
  private readonly locale = inject(LOCALE_ID);
  private readonly thresholds = signal<AlertThreshold[]>([]);

  readonly responsive = BILLING_CHART_RESPONSIVE;
  readonly chartHeight = CHART_HEIGHT;
  /** Empty charts shown while the first response is on its way. */
  readonly placeholders = [1, 2, 3, 4];
  readonly range = signal<MetricRange>('24h');
  readonly data = signal<ServiceMetricsResponse | null>(null);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);

  ngOnChanges(): void {
    this.load();
    this.loadThresholds();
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
          this.settled.emit();
        },
        error: () => {
          this.loading.set(false);
          this.error.set($localize`:@@featureServiceMetrics-loadFailed:Metrics could not be loaded.`);
          this.settled.emit();
        },
      });
  }

  private loadThresholds(): void {
    this.thresholdRequest?.unsubscribe();
    this.thresholds.set([]);
    this.thresholdRequest = this.thresholdService
      .thresholds(this.subscriptionId, this.itemId, this.adminMode)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((thresholds) => this.thresholds.set(thresholds));
  }

  /** Sources that failed (shown as one-line notes with the reason). */
  readonly notes = computed<ServiceMetricsSource[]>(() =>
    (this.data()?.sources ?? []).filter((source) => source.status === 'unavailable'),
  );

  /** Sources whose charts are only known with the first samples (scripts, plugins): one empty chart each. */
  readonly pendingSources = computed<ServiceMetricsSource[]>(() =>
    (this.data()?.sources ?? []).filter((source) => source.status === 'ok' && source.charts.length === 0),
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
          ...renderMetricChart(
            chart,
            this.data() ?? undefined,
            metricThresholdLines(this.thresholds(), source, chart, this.locale),
          ),
          sourceLabel: this.sourceLabel(source),
          trackKey: `${source.sourceType}-${source.sourceKey}-${chart.key}`,
        })),
      ),
  );

  /**
   * Badge / note label of a source: the provider's base metrics are the service's own ("Service", not the provider
   * implementation such as "Hetzner"); node agent and add-ons keep their name.
   */
  sourceLabel(source: ServiceMetricsSource): string {
    return source.sourceType === 'provider' ? this.serviceSourceLabel : source.title;
  }

  private readonly serviceSourceLabel = $localize`:@@featureServiceMetrics-sourceService:Service`;
}
