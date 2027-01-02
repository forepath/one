import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { FpcButtonComponent, FpcButtonGroupComponent } from '@forepath/shared/frontend/ui-components';

import { METRIC_RANGE_LABELS, METRIC_RANGES } from '../constants/chart-range.constants';
import type { ChartRange, MetricRange } from '../types/chart-range.types';

/**
 * Segmented time-range selector (default: 1 hour / 24 hours / 7 days / 30 days) for chart section headers: the Monitoring
 * section, containers and any add-on view with history charts.
 */
@Component({
  selector: 'decabill-metric-range-selector',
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
