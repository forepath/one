import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { METRIC_RANGES, type MetricRange } from '@forepath/decabill/frontend/data-access-billing-console';
import { FpcButtonComponent, FpcButtonGroupComponent } from '@forepath/shared/frontend/ui-components';

/** Labels of the standard metric ranges (shared by every chart header). */
export const METRIC_RANGE_LABELS: Record<MetricRange, string> = {
  '1h': $localize`:@@featureServiceMetrics-range1h:1 hour`,
  '24h': $localize`:@@featureServiceMetrics-range24h:24 hours`,
  '7d': $localize`:@@featureServiceMetrics-range7d:7 days`,
  '30d': $localize`:@@featureServiceMetrics-range30d:30 days`,
};

/**
 * Segmented time-range selector (1 hour / 24 hours / 7 days / 30 days) for chart section headers: the Monitoring
 * section, Container Manager and any add-on view with history charts.
 */
@Component({
  selector: 'framework-metric-range-selector',
  standalone: true,
  imports: [FpcButtonComponent, FpcButtonGroupComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './metric-range-selector.component.html',
})
export class MetricRangeSelectorComponent {
  readonly range = input.required<MetricRange>();
  readonly rangeChange = output<MetricRange>();

  readonly ranges = METRIC_RANGES;
  readonly labels = METRIC_RANGE_LABELS;
  readonly ariaLabel = $localize`:@@featureServiceMetrics-rangeAria:Time range`;

  select(range: MetricRange): void {
    if (range !== this.range()) {
      this.rangeChange.emit(range);
    }
  }
}
