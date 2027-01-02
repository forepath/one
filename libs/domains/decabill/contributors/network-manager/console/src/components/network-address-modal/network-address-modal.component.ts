import { ChangeDetectionStrategy, Component, input, linkedSignal, model, output } from '@angular/core';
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
import type { NetworkChangeRequest } from '../../types/network-manager.types';
import { looksLikeAddress } from '../../utils/network-inputs.utils';

/** Dialog for a new address of an interface. */
@Component({
  selector: 'decabill-network-address-modal',
  imports: [
    FormsModule,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './network-address-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkAddressModalComponent {
  readonly open = model(false);
  readonly interfaceName = input.required<string>();
  readonly submitted = output<NetworkChangeRequest>();

  protected readonly title = NETWORK_LABELS.add.address;
  /** Starts empty each time the dialog opens. */
  protected readonly address = linkedSignal<boolean, string>({
    source: this.open,
    computation: (isOpen, previous) => (isOpen ? '' : (previous?.value ?? '')),
  });

  protected submit(): void {
    const address = this.address().trim();

    if (!looksLikeAddress(address)) return;

    this.submitted.emit({ type: 'addAddress', interface: this.interfaceName(), address });
    this.open.set(false);
  }
}
