import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import {
  INTERCONNECT_DEFAULT_MTU,
  INTERCONNECT_MAX_DESCRIPTION_LENGTH,
  INTERCONNECT_MAX_MTU,
  INTERCONNECT_MAX_NAME_LENGTH,
  INTERCONNECT_MIN_MTU,
  NAME_PATTERN,
} from '../../constants/interconnect-limits.constants';
import { policyDefaultLabels, transportLabels } from '../../labels/interconnect.labels';
import { InterconnectFacade } from '../../state/interconnect/interconnect.facade';
import type { InterconnectNetworkInput } from '../../types/interconnect-mutations.types';
import type {
  InterconnectNetwork,
  InterconnectPolicyDefault,
  InterconnectTransport,
} from '../../types/interconnect.types';
import { looksLikeCidr } from '../../utils/interconnect-inputs.utils';

/** Create a network (customer) or change name, description, defaults and MTU of one. */
@Component({
  selector: 'decabill-interconnect-network-form-modal',
  imports: [
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './interconnect-network-form-modal.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class InterconnectNetworkFormModalComponent {
  private readonly facade = inject(InterconnectFacade);

  readonly open = model(false);
  /** Network to edit; null creates one. */
  readonly network = input<InterconnectNetwork | null>(null);

  readonly pending = toSignal(this.facade.pending$, { initialValue: null });
  readonly actionError = toSignal(this.facade.actionError$, { initialValue: null as string | null });

  readonly maxNameLength = INTERCONNECT_MAX_NAME_LENGTH;
  readonly maxDescriptionLength = INTERCONNECT_MAX_DESCRIPTION_LENGTH;
  readonly transportOptions = Object.entries(transportLabels()).map(([value, label]) => ({ value, label }));
  readonly policyOptions = Object.entries(policyDefaultLabels()).map(([value, label]) => ({ value, label }));

  readonly t = {
    createTitle: $localize`:@@interconnect-createNetwork:Create network`,
    editTitle: $localize`:@@interconnect-editNetwork:Edit network`,
    details: $localize`:@@interconnect-detailsCard:Details`,
    defaults: $localize`:@@interconnect-defaultsCard:Defaults`,
    addressing: $localize`:@@interconnect-addressingCard:Addressing`,
    name: $localize`:@@interconnect-colName:Name`,
    description: $localize`:@@interconnect-description:Description`,
    transport: $localize`:@@interconnect-defaultTransport:Default transport`,
    transportHint: $localize`:@@interconnect-defaultTransportHint:WireGuard encrypts. GRE and VXLAN are unencrypted: use them only over trusted networks.`,
    policy: $localize`:@@interconnect-defaultPolicy:Traffic in the network`,
    mtu: $localize`:@@interconnect-mtu:MTU`,
    mtuHint: $localize`:@@interconnect-mtuHint:Empty for the default of the transport.`,
    ipv4: $localize`:@@interconnect-ipv4Range:IPv4 range`,
    ipv4Hint: $localize`:@@interconnect-ipv4RangeHint:Empty for a free range from the pool. Must not overlap with your other networks.`,
    ipv6: $localize`:@@interconnect-ipv6:Also give the network an IPv6 range`,
    unencryptedWarning: $localize`:@@interconnect-unencryptedWarning:This transport does not encrypt: traffic between the servers can be read on the underlying network.`,
    save: $localize`:@@interconnect-save:Save`,
    create: $localize`:@@interconnect-create:Create`,
    invalidName: $localize`:@@interconnect-invalidName:Letters, digits, spaces and . , : ( ) / + - _ only.`,
  };

  name = '';
  description = '';
  defaultTransport: InterconnectTransport = 'wireguard';
  defaultPolicy: InterconnectPolicyDefault = 'allow';
  mtu = '';
  ipv4Cidr = '';
  ipv6 = true;

  readonly editing = computed(() => !!this.network());

  constructor() {
    effect(() => {
      if (!this.open()) return;

      const network = this.network();

      untracked(() => this.reset(network));
    });
  }

  mtuPlaceholder(): string {
    return String(INTERCONNECT_DEFAULT_MTU[this.defaultTransport] ?? 1420);
  }

  nameValid(): boolean {
    const name = this.name.trim();

    return !!name && name.length <= INTERCONNECT_MAX_NAME_LENGTH && NAME_PATTERN.test(name);
  }

  valid(): boolean {
    const mtu = this.mtu.trim();

    return (
      this.nameValid() &&
      this.description.length <= INTERCONNECT_MAX_DESCRIPTION_LENGTH &&
      (!mtu || (/^\d{4}$/.test(mtu) && Number(mtu) >= INTERCONNECT_MIN_MTU && Number(mtu) <= INTERCONNECT_MAX_MTU)) &&
      (this.editing() || !this.ipv4Cidr.trim() || looksLikeCidr(this.ipv4Cidr))
    );
  }

  unencrypted(): boolean {
    return this.defaultTransport !== 'wireguard';
  }

  submit(): void {
    if (!this.valid()) return;

    const mtu = this.mtu.trim() ? Number(this.mtu.trim()) : null;
    const input: InterconnectNetworkInput = {
      name: this.name.trim(),
      description: this.description.trim(),
      defaultTransport: this.defaultTransport,
      defaultPolicy: this.defaultPolicy,
      mtu,
    };
    const network = this.network();

    if (network) {
      this.facade.mutate({ type: 'updateNetwork', networkId: network.id, input });
      this.open.set(false);

      return;
    }

    // Create: the page closes the modal once the network exists (errors stay inline).
    this.facade.mutate({
      type: 'createNetwork',
      input: {
        ...input,
        ...(this.ipv4Cidr.trim() ? { ipv4Cidr: this.ipv4Cidr.trim() } : {}),
        ipv6: this.ipv6,
      },
    });
  }

  private reset(network: InterconnectNetwork | null): void {
    this.name = network?.name ?? '';
    this.description = network?.description ?? '';
    this.defaultTransport = network?.defaultTransport ?? 'wireguard';
    this.defaultPolicy = network?.defaultPolicy ?? 'allow';
    this.mtu = network?.mtu ? String(network.mtu) : '';
    this.ipv4Cidr = '';
    this.ipv6 = true;
  }
}
