import { NgTemplateOutlet } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  contentChildren,
  input,
  model,
  output,
} from '@angular/core';

import { FpcBoardLaneComponent } from '../board-lane/board-lane.component';
import {
  FpcDataTableComponent,
  FpcTableCellDirective,
  type FpcTableRowActionEvent,
} from '../data-table/data-table.component';
import type { FpcTableRowDropEvent } from '../data-table/data-table.drag';
import type { FpcTableColumn } from '../data-table/data-table.model';
import { FpcEmptyStateComponent } from '../empty-state/empty-state.component';
import { FpcLaneHeaderComponent } from '../lane-header/lane-header.component';
import type { FpcMenuItem } from '../menu/menu.types';
import { FpcSectionColumnComponent } from '../section-column/section-column.component';
import { FpcSectionRowComponent } from '../section-row/section-row.component';
import { FpcSpinnerComponent } from '../spinner/spinner.component';
import { FpcTabComponent } from '../tab/tab.component';
import { FpcTabGroupComponent } from '../tab-group/tab-group.component';

import type { FpcLane, FpcLaneMoveEvent } from './lane-board.types';

/**
 * Board with one lane per state: lane names, one toolbar for all lanes, and a stacked `fpc-data-table` in each lane.
 * Cards can be dragged to another lane. On small screens, tabs choose the lane that is shown.
 *
 * - `[fpcLaneBoardToolbar]`: search, filters and buttons, usually an `fpc-list-toolbar`
 * - `ng-template[fpcTableCell]`: content of a column, the same as in `fpc-data-table`
 *
 * The board knows nothing about its cards. Who may move them, and what then happens, is up to the page.
 */
@Component({
  selector: 'fpc-lane-board',
  standalone: true,
  imports: [
    FpcBoardLaneComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcLaneHeaderComponent,
    FpcSectionColumnComponent,
    FpcSectionRowComponent,
    FpcSpinnerComponent,
    FpcTabComponent,
    FpcTabGroupComponent,
    FpcTableCellDirective,
    NgTemplateOutlet,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'fpc-lane-board d-flex flex-column flex-grow-1 min-h-0' },
  templateUrl: './lane-board.component.html',
  styleUrl: './lane-board.component.scss',
})
export class FpcLaneBoardComponent<T = unknown> {
  readonly lanes = input.required<readonly FpcLane[]>();
  /** Shown cards per lane, after search and filters. `null` while nothing was loaded yet. */
  readonly rows = input.required<Readonly<Record<string, readonly T[] | undefined>> | null>();
  /** Lanes whose cards are all hidden by the search or a filter. They show `noMatchText` in place of `emptyText`. */
  readonly filteredLanes = input<readonly string[]>([]);
  readonly columns = input.required<readonly FpcTableColumn<T>[]>();
  readonly rowId = input.required<(row: T) => string>();
  /** The card whose details are open. */
  readonly activeRowId = input<string | null>(null);
  readonly rowMenu = input<((row: T) => readonly FpcMenuItem[]) | null>(null);
  /** Cards move only between the lanes of boards with the same name. */
  readonly dropGroup = input.required<string>();
  readonly rowDraggable = input<boolean | ((row: T) => boolean)>(true);
  readonly loading = input(false, { transform: booleanAttribute });
  readonly loadingLabel = input('Loading');
  /** Hint in a lane without cards, for example "Drop tickets here". */
  readonly emptyText = input.required<string>();
  readonly noMatchText = input.required<string>();
  /** First part of the `data-testid` attributes. */
  readonly testId = input('fpc-lane-board');
  /** The lane on small screens. */
  readonly selectedLane = model.required<string>();

  readonly rowActivate = output<T>();
  readonly rowAction = output<FpcTableRowActionEvent<T>>();
  readonly rowMove = output<FpcLaneMoveEvent<T>>();

  /** The cards have different heights, and the table cannot drag while it renders only the visible rows. */
  protected readonly neverVirtual = Number.MAX_SAFE_INTEGER;
  protected readonly cells = contentChildren(FpcTableCellDirective);

  protected selectLane(id: string | null): void {
    if (this.lanes().some((lane) => lane.id === id)) this.selectedLane.set(id as string);
  }

  protected move({ row, fromData, toData }: FpcTableRowDropEvent<T>): void {
    const isLane = this.lanes().some(({ id }) => id === toData);

    if (isLane && fromData !== toData) {
      this.rowMove.emit({ row, fromLane: String(fromData), toLane: String(toData) });
    }
  }
}
