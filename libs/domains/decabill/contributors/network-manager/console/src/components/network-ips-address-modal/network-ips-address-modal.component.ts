import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  linkedSignal,
  model,
  output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { NETWORK_IPS_LABELS } from '../../labels/network-ips.labels';
import { looksLikeAddress } from '../../utils/network-inputs.utils';

/** Dialog for an address that is blocked, or one that is never blocked. */
@Component({
  selector: 'decabill-network-ips-address-modal',
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './network-ips-address-modal.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NetworkIpsAddressModalComponent {
  readonly open = model(false);
  readonly purpose = input.required<'block' | 'allow'>();
  readonly busy = input(false, { transform: booleanAttribute });
  readonly error = input<string | null>(null);
  readonly submitted = output<string>();

  protected readonly t = NETWORK_IPS_LABELS;
  /** Starts empty each time the dialog opens. */
  protected readonly address = linkedSignal<boolean, string>({
    source: this.open,
    computation: (isOpen, previous) => (isOpen ? '' : (previous?.value ?? '')),
  });
  /** Whole networks can only be allowed. */
  protected readonly isValid = computed(
    () => looksLikeAddress(this.address()) && (this.purpose() === 'allow' || !this.address().includes('/')),
  );

  protected submit(): void {
    if (this.isValid()) this.submitted.emit(this.address().trim());
  }
}
