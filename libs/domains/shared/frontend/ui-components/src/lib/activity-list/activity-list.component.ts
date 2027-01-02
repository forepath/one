import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import type { FpcBadgeTone } from '../badge/badge.component';
import { FpcDataTableComponent, FpcTableCellDirective } from '../data-table/data-table.component';
import type { FpcTableColumn } from '../data-table/data-table.model';
import { FpcDatePipe } from '../format/format.pipes';
import { FpcItemCardComponent } from '../item-card/item-card.component';

export interface FpcActivity {
  readonly id: string;
  readonly at: string | Date;
  /** What has happened, in the language of the person. */
  readonly label: string;
  readonly tone: FpcBadgeTone;
  /** Who did it. */
  readonly actor?: string | null;
}

/** Card with everything that has happened to a record: action, time and person. */
@Component({
  selector: 'fpc-activity-list',
  standalone: true,
  imports: [FpcDataTableComponent, FpcDatePipe, FpcItemCardComponent, FpcTableCellDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-activity-list d-block' },
  templateUrl: './activity-list.component.html',
})
export class FpcActivityListComponent {
  readonly entries = input.required<readonly FpcActivity[]>();
  readonly title = input.required<string>();
  readonly actionLabel = input.required<string>();
  readonly timeLabel = input.required<string>();
  readonly actorLabel = input.required<string>();
  /** Under this key the browser remembers sorting and page size. */
  readonly persistKey = input<string | null>(null);

  protected readonly columns = computed((): FpcTableColumn<FpcActivity>[] => [
    {
      id: 'action',
      label: this.actionLabel(),
      type: 'state',
      state: ({ label, tone }) => ({ label, tone }),
      iconOnly: false,
    },
    {
      id: 'time',
      label: this.timeLabel(),
      value: ({ at }) => (at instanceof Date ? at.toISOString() : at),
      required: true,
      priority: 1,
    },
    { id: 'actor', label: this.actorLabel(), value: ({ actor }) => actor ?? '', priority: 1 },
  ]);
}
