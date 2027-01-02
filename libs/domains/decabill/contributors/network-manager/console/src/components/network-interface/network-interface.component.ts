import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  type FpcKeyValueItem,
  FpcKeyValueListComponent,
  type FpcMenuItem,
  FpcPanelComponent,
  FpcPanelGridComponent,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';

import {
  NETWORK_COLUMN_LABELS,
  NETWORK_FAMILY_LABELS,
  NETWORK_LABELS,
  NETWORK_LIST_LABELS,
  NETWORK_REMOVE_MENU,
  ownedTitle,
} from '../../labels/network-manager.labels';
import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import type { NetworkConfirmation } from '../../types/network-manager-tab.types';
import type { NetworkAddress, NetworkChangeRequest, NetworkInterface } from '../../types/network-manager.types';
import { interfaceFacts } from '../../utils/network-facts.utils';
import { NetworkAddressModalComponent } from '../network-address-modal/network-address-modal.component';

/** One interface: its facts, whether it is up, and its addresses. */
@Component({
  selector: 'decabill-network-interface',
  imports: [
    FpcAlertComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcKeyValueListComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    NetworkAddressModalComponent,
  ],
  templateUrl: './network-interface.component.html',
  host: { class: 'd-block h-100' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkInterfaceComponent {
  private readonly facade = inject(NetworkManagerFacade);

  readonly confirmationRequested = output<NetworkConfirmation>();

  protected readonly labels = NETWORK_LABELS;
  protected readonly ownedTitle = ownedTitle;
  protected readonly bringUpLabel = $localize`:@@network-manager-bringUp:Bring up`;
  protected readonly bringDownLabel = $localize`:@@network-manager-bringDown:Bring down`;
  protected readonly columns: FpcTableColumn<NetworkAddress>[] = [
    {
      id: 'address',
      label: NETWORK_COLUMN_LABELS.address,
      value: (address) => this.rowId(address),
      required: true,
      mono: true,
    },
    { id: 'family', label: NETWORK_COLUMN_LABELS.family, value: (address) => NETWORK_FAMILY_LABELS[address.family] },
    { id: 'scope', label: $localize`:@@network-manager-colScope:Scope`, value: (address) => address.scope },
    { id: 'origin', label: NETWORK_COLUMN_LABELS.origin, value: (address) => this.originLabel(address) },
  ];

  protected readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  protected readonly selectedInterface = toSignal(this.facade.selectedInterface$, { initialValue: null });
  protected readonly writable = toSignal(this.facade.writable$, { initialValue: false });
  protected readonly busy = toSignal(this.facade.busy$, { initialValue: false });
  protected readonly facts = computed<FpcKeyValueItem[]>(() => {
    const iface = this.selectedInterface();

    return iface ? interfaceFacts(iface) : [];
  });
  protected readonly addressOpen = signal(false);

  protected readonly rowId = (address: NetworkAddress): string => `${address.address}/${address.prefixLength}`;
  protected readonly rowMenu = (address: NetworkAddress): FpcMenuItem[] =>
    this.writable() && address.managed && address.entryId && !address.owner ? [...NETWORK_REMOVE_MENU] : [];

  protected apply(change: NetworkChangeRequest): void {
    this.facade.apply(change);
  }

  protected chooseAction(address: NetworkAddress, action: string): void {
    const { entryId } = address;

    if (action !== 'delete' || !entryId) return;

    this.confirmationRequested.emit({
      title: $localize`:@@network-manager-removeAddressTitle:Remove address`,
      message: $localize`:@@network-manager-removeAddressText:The address is removed from the interface and is not restored after a reboot.`,
      confirmLabel: NETWORK_LABELS.remove,
      danger: true,
      run: () => this.apply({ type: 'removeAddress', entryId }),
    });
  }

  protected setLinkState(iface: NetworkInterface, state: 'up' | 'down'): void {
    const change: NetworkChangeRequest = { type: 'setLinkState', interface: iface.name, state };

    if (state === 'up') {
      this.apply(change);

      return;
    }

    this.confirmationRequested.emit({
      title: this.bringDownLabel,
      message: $localize`:@@network-manager-bringDownText:Traffic over this interface stops until it is brought up again or the server restarts.`,
      confirmLabel: this.bringDownLabel,
      danger: true,
      run: () => this.apply(change),
    });
  }

  private originLabel(address: NetworkAddress): string {
    if (address.owner) return address.owner.label;

    if (address.managed) return NETWORK_LIST_LABELS.decabill;

    return address.dynamic
      ? $localize`:@@network-manager-originDhcp:DHCP / SLAAC`
      : $localize`:@@network-manager-originServer:Server`;
  }
}
