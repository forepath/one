import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  FpcButtonComponent,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  type FpcMenuItem,
  FpcPanelComponent,
  FpcPanelGridComponent,
  type FpcTableColumn,
  type FpcTableState,
} from '@forepath/shared/frontend/ui-components';

import {
  linkOriginLabel,
  linkOriginState,
  NETWORK_COLUMN_LABELS,
  NETWORK_LABELS,
  NETWORK_LINK_MENU,
  NETWORK_LIST_LABELS,
} from '../../labels/network-manager.labels';
import { NetworkManagerFacade } from '../../state/network-manager/network-manager.facade';
import type { NetworkConfirmation } from '../../types/network-manager-tab.types';
import type { NetworkBond, NetworkChangeRequest, NetworkVlan } from '../../types/network-manager.types';
import { NetworkBondModalComponent } from '../network-bond-modal/network-bond-modal.component';
import { NetworkVlanModalComponent } from '../network-vlan-modal/network-vlan-modal.component';

/** Bonds and VLANs of the server. Those of the system can only be read. */
@Component({
  selector: 'decabill-network-links',
  imports: [
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcPanelComponent,
    FpcPanelGridComponent,
    NetworkBondModalComponent,
    NetworkVlanModalComponent,
  ],
  templateUrl: './network-links.component.html',
  host: { class: 'd-block h-100' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkLinksComponent {
  private readonly facade = inject(NetworkManagerFacade);

  readonly confirmationRequested = output<NetworkConfirmation>();

  protected readonly title = NETWORK_LIST_LABELS.views.links;
  protected readonly createBondLabel = $localize`:@@network-manager-createBond:Create bond`;
  protected readonly createVlanLabel = $localize`:@@network-manager-createVlan:Create VLAN`;
  protected readonly bondColumns: FpcTableColumn<NetworkBond>[] = [
    { id: 'state', label: NETWORK_COLUMN_LABELS.state, type: 'state', state: (bond) => this.bondState(bond) },
    { id: 'name', label: NETWORK_COLUMN_LABELS.name, value: (bond) => bond.name, required: true, mono: true },
    { id: 'mode', label: $localize`:@@network-manager-colMode:Mode`, value: (bond) => bond.mode ?? '-' },
    {
      id: 'members',
      label: $localize`:@@network-manager-bondMembers:Members`,
      value: (bond) => bond.members.join(', ') || '-',
      mono: true,
    },
    { id: 'origin', label: NETWORK_COLUMN_LABELS.origin, value: (bond) => linkOriginLabel(bond.origin), priority: 2 },
    { id: 'mtu', label: 'MTU', value: (bond) => bond.mtu ?? '-', priority: 3 },
  ];
  protected readonly vlanColumns: FpcTableColumn<NetworkVlan>[] = [
    { id: 'state', label: NETWORK_COLUMN_LABELS.state, type: 'state', state: (vlan) => this.vlanState(vlan) },
    { id: 'name', label: NETWORK_COLUMN_LABELS.name, value: (vlan) => vlan.name, required: true, mono: true },
    {
      id: 'parent',
      label: $localize`:@@network-manager-colParent:Parent interface`,
      value: (vlan) => vlan.parent ?? '-',
      mono: true,
    },
    {
      id: 'vlanId',
      label: $localize`:@@network-manager-colVlanId:VLAN ID`,
      value: (vlan) => vlan.vlanId ?? '-',
    },
    { id: 'origin', label: NETWORK_COLUMN_LABELS.origin, value: (vlan) => linkOriginLabel(vlan.origin), priority: 2 },
    { id: 'mtu', label: 'MTU', value: (vlan) => vlan.mtu ?? '-', priority: 3 },
  ];
  private readonly missingState: FpcTableState = {
    label: NETWORK_LABELS.missing,
    tone: 'warning',
    icon: 'exclamation-triangle',
  };

  protected readonly overview = toSignal(this.facade.overview$, { initialValue: null });
  protected readonly writable = toSignal(this.facade.writable$, { initialValue: false });
  protected readonly busy = toSignal(this.facade.busy$, { initialValue: false });
  protected readonly bondOpen = signal(false);
  protected readonly editedBond = signal<NetworkBond | null>(null);
  protected readonly vlanOpen = signal(false);
  protected readonly editedVlan = signal<NetworkVlan | null>(null);

  protected readonly rowId = (link: NetworkBond | NetworkVlan): string => link.name;
  protected readonly rowMenu = (link: NetworkBond | NetworkVlan): FpcMenuItem[] =>
    this.writable() && link.origin === 'decabill' && link.entryId ? [...NETWORK_LINK_MENU] : [];

  protected apply(change: NetworkChangeRequest): void {
    this.facade.apply(change);
  }

  /** Without a bond the dialog creates one. */
  protected openBond(bond: NetworkBond | null): void {
    this.editedBond.set(bond);
    this.bondOpen.set(true);
  }

  protected openVlan(vlan: NetworkVlan | null): void {
    this.editedVlan.set(vlan);
    this.vlanOpen.set(true);
  }

  protected chooseBondAction(bond: NetworkBond, action: string): void {
    const { entryId } = bond;

    if (!entryId || bond.origin !== 'decabill') return;

    if (action === 'edit') this.openBond(bond);

    if (action !== 'delete') return;

    this.confirmationRequested.emit({
      title: $localize`:@@network-manager-removeBondTitle:Remove bond`,
      message: $localize`:@@network-manager-removeBondText:The bond is removed and its members are released. Addresses, routes and VLANs on the bond must be removed first.`,
      confirmLabel: NETWORK_LABELS.remove,
      danger: true,
      run: () => this.apply({ type: 'deleteBond', entryId }),
    });
  }

  protected chooseVlanAction(vlan: NetworkVlan, action: string): void {
    const { entryId } = vlan;

    if (!entryId || vlan.origin !== 'decabill') return;

    if (action === 'edit') this.openVlan(vlan);

    if (action !== 'delete') return;

    this.confirmationRequested.emit({
      title: $localize`:@@network-manager-removeVlanTitle:Remove VLAN`,
      message: $localize`:@@network-manager-removeVlanText:The VLAN is removed from its parent interface. Addresses and routes on the VLAN must be removed first.`,
      confirmLabel: NETWORK_LABELS.remove,
      danger: true,
      run: () => this.apply({ type: 'deleteVlan', entryId }),
    });
  }

  private bondState(bond: NetworkBond): FpcTableState {
    return bond.status === 'missing' ? this.missingState : linkOriginState(bond.origin);
  }

  private vlanState(vlan: NetworkVlan): FpcTableState {
    switch (vlan.status) {
      case 'waiting_parent':
        return {
          label: $localize`:@@network-manager-waitingParent:Waiting for the parent interface`,
          tone: 'info',
          icon: 'hourglass-split',
        };
      case 'parent_unsupported':
        return {
          label: $localize`:@@network-manager-vlanParentUnsupported:The parent interface cannot carry VLANs (Layer 3)`,
          tone: 'warning',
          icon: 'exclamation-triangle',
        };
      case 'missing':
        return this.missingState;
      default:
        return linkOriginState(vlan.origin);
    }
  }
}
