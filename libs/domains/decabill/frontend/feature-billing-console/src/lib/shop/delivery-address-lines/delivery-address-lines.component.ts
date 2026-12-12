import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { DeliveryAddressSnapshot } from '@forepath/decabill/frontend/data-access-billing-console';

import { deliveryAddressLines } from '../shop-labels';

/** A delivery address as separate lines: company (else recipient) in bold, the phone set apart; a dash when empty. */
@Component({
  selector: 'framework-delivery-address-lines',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-flex flex-column' },
  templateUrl: './delivery-address-lines.component.html',
})
export class DeliveryAddressLinesComponent {
  readonly address = input<DeliveryAddressSnapshot | null | undefined>(null);

  protected readonly lines = computed(() => deliveryAddressLines(this.address()));
}
