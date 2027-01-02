import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormSwitchComponent,
  type FpcMenuItem,
  FpcPanelComponent,
  FpcPanelGridComponent,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import {
  NETWORK_COLUMN_LABELS,
  NETWORK_FAMILY_LABELS,
  NETWORK_LABELS,
  NETWORK_REMOVE_MENU,
  ownedTitle,
} from '../../labels/network-manager.labels';
import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import type { NetworkConfirmation } from '../../types/network-manager-tab.types';
import type {
  NetworkChangeRequest,
  NetworkFamily,
  NetworkMasquerade,
  NetworkRowOwner,
} from '../../types/network-manager.types';
import { NetworkNatModalComponent } from '../network-nat-modal/network-nat-modal.component';

/** Whether the server forwards packets, and its NAT rules. */
@Component({
  selector: 'decabill-network-forwarding',
  imports: [
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormSwitchComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    NetworkNatModalComponent,
  ],
  templateUrl: './network-forwarding.component.html',
  host: { class: 'd-block h-100' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkForwardingComponent {
  private readonly facade = inject(NetworkManagerFacade);

  readonly confirmationRequested = output<NetworkConfirmation>();

  protected readonly labels = NETWORK_LABELS;
  protected readonly familyLabels = NETWORK_FAMILY_LABELS;
  protected readonly families: readonly NetworkFamily[] = ['ipv4', 'ipv6'];
  protected readonly ownedTitle = ownedTitle;
  protected readonly columns: FpcTableColumn<NetworkMasquerade>[] = [
    {
      id: 'source',
      label: $localize`:@@network-manager-colSourceNetwork:Source network`,
      value: (nat) => nat.source,
      required: true,
      mono: true,
    },
    {
      id: 'interface',
      label: $localize`:@@network-manager-colEgress:Outgoing interface`,
      value: (nat) => nat.interface,
    },
    { id: 'family', label: NETWORK_COLUMN_LABELS.family, value: (nat) => NETWORK_FAMILY_LABELS[nat.family] },
    { id: 'owner', label: NETWORK_COLUMN_LABELS.managedBy, value: (nat) => nat.owner?.label ?? '', priority: 2 },
  ];

  protected readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  protected readonly writable = toSignal(this.facade.writable$, { initialValue: false });
  protected readonly busy = toSignal(this.facade.busy$, { initialValue: false });
  /** Forwarding that another add-on needs cannot be switched off here. */
  protected readonly forwardingOwners = computed<Partial<Record<NetworkFamily, NetworkRowOwner | null>>>(
    () => this.overview()?.forwardingOwners ?? {},
  );
  protected readonly natOpen = signal(false);

  protected readonly rowMenu = (nat: NetworkMasquerade): FpcMenuItem[] =>
    this.writable() && !nat.owner ? [...NETWORK_REMOVE_MENU] : [];

  protected apply(change: NetworkChangeRequest): void {
    this.facade.apply(change);
  }

  protected setForwarding(family: NetworkFamily, enabled: boolean): void {
    this.apply({ type: 'setForwarding', family, enabled });
  }

  protected chooseAction(nat: NetworkMasquerade, action: string): void {
    if (action !== 'delete') return;

    this.confirmationRequested.emit({
      title: $localize`:@@network-manager-removeNatTitle:Remove NAT rule`,
      message: $localize`:@@network-manager-removeNatText:Hosts of this network can no longer reach other networks through this server.`,
      confirmLabel: NETWORK_LABELS.remove,
      danger: true,
      run: () => this.apply({ type: 'removeMasquerade', entryId: nat.id }),
    });
  }
}
