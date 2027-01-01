import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { METRIC_RANGES, type MetricRange } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcButtonComponent, FpcButtonGroupComponent } from '@forepath/shared/frontend/ui-components';

/** Time ranges of chart sections: the metric ranges plus 12 months (monthly values, e.g. usage meters). */
export type ChartRange = MetricRange | '12m';

/** Labels of the ranges (shared by every chart header). */
export const METRIC_RANGE_LABELS: Record<ChartRange, string> = {
  '1h': $localize`:@@featureServiceMetrics-range1h:1 hour`,
  '24h': $localize`:@@featureServiceMetrics-range24h:24 hours`,
  '7d': $localize`:@@featureServiceMetrics-range7d:7 days`,
  '30d': $localize`:@@featureServiceMetrics-range30d:30 days`,
  '12m': $localize`:@@featureServiceMetrics-range12m:12 months`,
};

/**
 * Segmented time-range selector (default: 1 hour / 24 hours / 7 days / 30 days) for chart section headers: the Monitoring
 * section, Container Manager and any add-on view with history charts.
 */
@Component({
  selector: 'framework-metric-range-selector',
  standalone: true,
  imports: [FpcButtonComponent, FpcButtonGroupComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './metric-range-selector.component.html',
})
export class MetricRangeSelectorComponent<T extends ChartRange = MetricRange> {
  readonly range = input.required<T>();
  readonly ranges = input<readonly T[]>(METRIC_RANGES as readonly ChartRange[] as readonly T[]);
  readonly rangeChange = output<T>();

  readonly labels = METRIC_RANGE_LABELS;
  readonly ariaLabel = $localize`:@@featureServiceMetrics-rangeAria:Time range`;

  select(range: T): void {
    if (range !== this.range()) {
      this.rangeChange.emit(range);
    }
  }
}
