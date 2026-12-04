import { ChangeDetectionStrategy, Component, ViewEncapsulation } from '@angular/core';

/**
 * One row of badges in a table cell (same rules as framework-dunning-badges): the data tables shrink d-flex /
 * d-inline-flex cell wrappers to the column (min-width 0, ellipsis), which stacks or clips badges. Plain inline-flex
 * without wrapping keeps the cell's min-content at the full badge row, so the column sizes to it and the table's own
 * overflow handling scrolls. Not encapsulated: the projected badges must match the child rule.
 */
@Component({
  selector: 'framework-vehicle-badge-row',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  host: { class: 'vehicle-badge-row' },
  styles: [
    '.vehicle-badge-row { display: inline-flex; flex-wrap: nowrap; align-items: center; gap: 0.25rem; white-space: nowrap; vertical-align: middle; }',
    '.vehicle-badge-row > * { flex-shrink: 0; }',
  ],
  template: '<ng-content />',
})
export class VehicleBadgeRowComponent {}
