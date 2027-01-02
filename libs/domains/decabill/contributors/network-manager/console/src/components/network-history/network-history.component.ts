import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcDataTableComponent,
  FpcDatePipe,
  FpcEmptyStateComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  FpcTableCellDirective,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import {
  changeStatusTone,
  NETWORK_CHANGE_KIND_LABELS,
  NETWORK_CHANGE_STATUS_LABELS,
  NETWORK_COLUMN_LABELS,
  NETWORK_LIST_LABELS,
} from '../../labels/network-manager.labels';
import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import type { NetworkChange } from '../../types/network-manager.types';

/** The last changes of the server and how they ended. */
@Component({
  selector: 'decabill-network-history',
  imports: [
    FpcDataTableComponent,
    FpcDatePipe,
    FpcEmptyStateComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './network-history.component.html',
  host: { class: 'd-block h-100' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkHistoryComponent {
  private readonly facade = inject(NetworkManagerFacade);

  protected readonly title = NETWORK_LIST_LABELS.views.history;
  protected readonly columns: FpcTableColumn<NetworkChange>[] = [
    {
      id: 'state',
      label: NETWORK_COLUMN_LABELS.state,
      type: 'state',
      state: (change) => ({ label: this.statusLabel(change), tone: changeStatusTone(change.status) }),
    },
    {
      id: 'kind',
      label: $localize`:@@network-manager-colChange:Change`,
      value: (change) => NETWORK_CHANGE_KIND_LABELS[change.kind] ?? change.kind,
      required: true,
    },
    {
      id: 'status',
      label: $localize`:@@network-manager-colStatus:Status`,
      value: (change) => this.statusLabel(change),
    },
    { id: 'createdAt', label: $localize`:@@network-manager-colDate:Date`, value: (change) => change.createdAt },
    {
      id: 'error',
      label: $localize`:@@network-manager-colError:Error`,
      value: (change) => change.error ?? '',
      priority: 2,
    },
  ];

  protected readonly overview = toSignal(this.facade.overview$, { initialValue: null });

  private statusLabel(change: NetworkChange): string {
    return NETWORK_CHANGE_STATUS_LABELS[change.status] ?? change.status;
  }
}
