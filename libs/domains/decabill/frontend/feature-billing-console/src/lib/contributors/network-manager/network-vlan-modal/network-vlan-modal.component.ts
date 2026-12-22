import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import {
  defaultVlanName,
  looksLikeVlanName,
  parseOptionalInt,
  vlanParentCandidates,
} from '../network-manager-tab/network-manager-tab.utils';
import type { NetworkChangeRequest, NetworkManagerOverview, NetworkVlan } from '../network-manager.types';

/**
 * Create / edit a VLAN of the Network Manager: parent (create only; physical interfaces, bonds and Layer-2 tunnels of
 * other add-ons), VLAN id, name (default `<parent>.<id>`) and MTU. Emits the change request; the tab runs it.
 */
@Component({
  selector: 'framework-network-vlan-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './network-vlan-modal.component.html',
})
export class NetworkVlanModalComponent {
  readonly open = model(false);
  readonly overview = input<NetworkManagerOverview | null>(null);
  /** Decabill VLAN to edit; null creates one. */
  readonly vlan = input<NetworkVlan | null>(null);
  readonly submitted = output<NetworkChangeRequest>();

  readonly parent = signal('');
  readonly vlanId = signal('');
  readonly name = signal('');
  readonly mtu = signal('');

  readonly createTitle = $localize`:@@featureNetworkManager-createVlan:Create VLAN`;
  readonly editTitle = $localize`:@@featureNetworkManager-editVlan:Edit VLAN`;

  readonly editing = computed(() => this.vlan() !== null);
  readonly parents = computed(() => {
    const overview = this.overview();

    return overview ? vlanParentCandidates(overview) : [];
  });
  /** Placeholder of the name field: the default name, when it fits. */
  readonly defaultName = computed(() => {
    const id = parseOptionalInt(this.vlanId(), 1, 4094);

    return defaultVlanName(this.parent(), typeof id === 'number' ? id : null) ?? '';
  });

  constructor() {
    effect(() => {
      if (this.open()) {
        untracked(() => this.reset());
      }
    });
  }

  reset(): void {
    const vlan = this.vlan();

    this.parent.set(vlan?.parent ?? this.parents()[0]?.name ?? '');
    this.vlanId.set(vlan?.vlanId !== null && vlan?.vlanId !== undefined ? String(vlan.vlanId) : '');
    // A default name stays empty, so it follows a new id.
    this.name.set(vlan && vlan.name !== `${vlan.parent}.${vlan.vlanId}` ? vlan.name : '');
    this.mtu.set(vlan?.mtu !== null && vlan?.mtu !== undefined ? String(vlan.mtu) : '');
  }

  valid(): boolean {
    const id = parseOptionalInt(this.vlanId(), 1, 4094);
    const mtu = parseOptionalInt(this.mtu(), 576, 9216);
    const name = this.name().trim();

    return (
      !!this.parent() &&
      typeof id === 'number' &&
      mtu !== null &&
      (name ? looksLikeVlanName(name) : !!this.defaultName())
    );
  }

  submit(): void {
    if (!this.valid()) return;

    const vlanId = parseOptionalInt(this.vlanId(), 1, 4094) as number;
    const mtu = parseOptionalInt(this.mtu(), 576, 9216) ?? null;
    const name = this.name().trim();
    const vlan = this.vlan();

    if (vlan?.entryId) {
      this.submitted.emit({
        type: 'updateVlan',
        entryId: vlan.entryId,
        vlan: { vlanId, mtu, ...(name ? { name } : {}) },
      });
    } else {
      this.submitted.emit({
        type: 'createVlan',
        vlan: { parent: this.parent(), vlanId, ...(name ? { name } : {}), ...(mtu !== null ? { mtu } : {}) },
      });
    }

    this.open.set(false);
  }
}
