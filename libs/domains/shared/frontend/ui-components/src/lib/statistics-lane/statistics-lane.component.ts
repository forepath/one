import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { FpcAlertComponent } from '../alert/alert.component';
import { FpcBoardLaneComponent } from '../board-lane/board-lane.component';
import { FpcFormControlComponent } from '../form-control/form-control.component';
import { FpcFormFieldComponent } from '../form-field/form-field.component';
import { FpcLaneHeaderComponent } from '../lane-header/lane-header.component';
import { FpcListToolbarComponent } from '../list-toolbar/list-toolbar.component';
import { FpcPanelGridComponent } from '../panel-grid/panel-grid.component';

/** Start and end of a period as `YYYY-MM-DD`, empty = open. */
export interface FpcPeriod {
  from: string;
  to: string;
}

let nextId = 0;

/**
 * Lane with key figures and charts next to a list: title, chosen period in words, drawer with the period and further
 * filters, and the panels one below the other.
 *
 * Slots: default = the `fpc-panel`s, `[fpcStatisticsFilters]` = further filters after the period,
 * `[fpcStatisticsNotice]` = remarks above the panels.
 */
@Component({
  selector: 'fpc-statistics-lane',
  standalone: true,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcBoardLaneComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcLaneHeaderComponent,
    FpcListToolbarComponent,
    FpcPanelGridComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-block h-100', '[attr.title]': 'null' },
  templateUrl: './statistics-lane.component.html',
})
export class FpcStatisticsLaneComponent {
  protected readonly id = `fpc-statistics-lane-${nextId++}`;

  readonly title = input.required<string>();
  /** What the figures are about, such as "1/1/2027 to today, all customers". */
  readonly scope = input('');
  readonly filtersOpen = model(false);
  readonly filtersTitle = input<string | null>(null);
  /** Filters that differ from their defaults. */
  readonly activeCount = input(0);
  /** Values of the two date fields. `null` = the page has no period. */
  readonly period = input<FpcPeriod | null>(null);
  readonly fromLabel = input('From');
  readonly toLabel = input('To');
  readonly error = input<string | null>(null);

  readonly periodChange = output<Partial<FpcPeriod>>();
  readonly applied = output<void>();
  readonly cleared = output<void>();
}
