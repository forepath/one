import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { DeliveryAddressSnapshot } from '@forepath/decabill/frontend/data-access-billing-console';

import { deliveryAddressLines } from './shop-labels';

/** A delivery address as separate lines: company (else recipient) in bold, the phone set apart; a dash when empty. */
@Component({
  selector: 'framework-delivery-address-lines',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'd-flex flex-column' },
  template: `
    @for (line of lines(); track $index) {
      <span [class.fw-semibold]="line.kind === 'title'" [class.mt-2]="line.kind === 'phone'">{{ line.text }}</span>
    } @empty {
      <span>—</span>
    }
  `,
})
export class DeliveryAddressLinesComponent {
  readonly address = input<DeliveryAddressSnapshot | null | undefined>(null);

  protected readonly lines = computed(() => deliveryAddressLines(this.address()));
}
