import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcPanelComponent,
  FpcPanelGridComponent,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import { NETWORK_COLUMN_LABELS, NETWORK_LABELS, NETWORK_LIST_LABELS } from '../../labels/network-manager.labels';
import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import type { NetworkListeningPort } from '../../types/network-manager.types';

/** Ports on which programs of the server listen. */
@Component({
  selector: 'decabill-network-ports',
  imports: [FpcDataTableComponent, FpcEmptyStateComponent, FpcPanelComponent, FpcPanelGridComponent],
  templateUrl: './network-ports.component.html',
  host: { class: 'd-block h-100' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkPortsComponent {
  private readonly facade = inject(NetworkManagerFacade);

  protected readonly title = NETWORK_LIST_LABELS.views.ports;
  protected readonly columns: FpcTableColumn<NetworkListeningPort>[] = [
    { id: 'port', label: NETWORK_COLUMN_LABELS.port, value: (port) => port.port, required: true, mono: true },
    { id: 'protocol', label: $localize`:@@network-manager-colProtocol:Protocol`, value: (port) => port.protocol },
    { id: 'address', label: NETWORK_COLUMN_LABELS.address, value: (port) => port.address, mono: true },
    {
      id: 'process',
      label: $localize`:@@network-manager-colProcess:Process`,
      value: (port) => port.process ?? '-',
    },
    {
      id: 'public',
      label: $localize`:@@network-manager-colPublic:Reachable from outside`,
      value: (port) => (port.public ? NETWORK_LABELS.yes : NETWORK_LABELS.no),
    },
  ];

  protected readonly overview = toSignal(this.facade.overview$, { initialValue: null });

  protected readonly rowId = (port: NetworkListeningPort): string => `${port.protocol}/${port.address}/${port.port}`;
}
