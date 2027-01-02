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

import type { NetworkChangeRequest, NetworkManagerOverview, NetworkVlan } from '../../types/network-manager.types';
import { looksLikeVlanName, parseOptionalInt } from '../../utils/network-inputs.utils';
import { defaultVlanName, vlanParentCandidates } from '../../utils/network-links.utils';

/**
 * Create / edit a VLAN of the server: parent (create only; physical interfaces, bonds and Layer-2 tunnels of
 * other add-ons), VLAN id, name (default `<parent>.<id>`) and MTU. Emits the change request; the view sends it.
 */
@Component({
  selector: 'decabill-network-vlan-modal',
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
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkVlanModalComponent {
  readonly open = model(false);
  readonly overview = input<NetworkManagerOverview | null>(null);
  /** Decabill VLAN to edit; null creates one. */
  readonly vlan = input<NetworkVlan | null>(null);
  readonly submitted = output<NetworkChangeRequest>();

  protected readonly parent = signal('');
  protected readonly vlanId = signal('');
  protected readonly name = signal('');
  protected readonly mtu = signal('');

  protected readonly createTitle = $localize`:@@network-manager-createVlan:Create VLAN`;
  protected readonly editTitle = $localize`:@@network-manager-editVlan:Edit VLAN`;

  protected readonly editing = computed(() => this.vlan() !== null);
  protected readonly parents = computed(() => {
    const overview = this.overview();

    return overview ? vlanParentCandidates(overview) : [];
  });
  /** Placeholder of the name field: the default name, when it fits. */
  protected readonly defaultName = computed(() => {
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

  protected valid(): boolean {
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

  protected submit(): void {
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

  private reset(): void {
    const vlan = this.vlan();

    this.parent.set(vlan?.parent ?? this.parents()[0]?.name ?? '');
    this.vlanId.set(vlan?.vlanId !== null && vlan?.vlanId !== undefined ? String(vlan.vlanId) : '');
    // A default name stays empty, so it follows a new id.
    this.name.set(vlan && vlan.name !== `${vlan.parent}.${vlan.vlanId}` ? vlan.name : '');
    this.mtu.set(vlan?.mtu !== null && vlan?.mtu !== undefined ? String(vlan.mtu) : '');
  }
}
