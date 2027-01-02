import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  model,
  output,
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

import { NETWORK_LABELS } from '../../labels/network-manager.labels';
import type { NetworkChangeRequest, NetworkManagerOverview } from '../../types/network-manager.types';
import { usableInterfaceNames } from '../../utils/network-format.utils';
import { looksLikeAddress } from '../../utils/network-inputs.utils';

/** Dialog for a new NAT rule. */
@Component({
  selector: 'decabill-network-nat-modal',
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './network-nat-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkNatModalComponent {
  readonly open = model(false);
  readonly overview = input.required<NetworkManagerOverview | null>();
  readonly submitted = output<NetworkChangeRequest>();

  protected readonly title = NETWORK_LABELS.add.nat;
  protected readonly interfaces = computed(() => usableInterfaceNames(this.overview()));
  /** Both fields start anew each time the dialog opens. */
  protected readonly source = linkedSignal<boolean, string>({
    source: this.open,
    computation: (isOpen, previous) => (isOpen ? '' : (previous?.value ?? '')),
  });
  protected readonly interfaceName = linkedSignal<boolean, string>({
    source: this.open,
    computation: (isOpen, previous) =>
      isOpen
        ? untracked(() => this.overview()?.primaryInterface ?? this.interfaces()[0] ?? '')
        : (previous?.value ?? ''),
  });

  protected submit(): void {
    const source = this.source().trim();

    if (!this.interfaceName() || !looksLikeAddress(source)) return;

    this.submitted.emit({ type: 'addMasquerade', interface: this.interfaceName(), source });
    this.open.set(false);
  }
}
