import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  FpcAlertComponent,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';

import type { DomainDnsAccount, DomainOrderForm } from '../../types/domain-order.types';
import { areOrderNameserversValid } from '../../utils/domain-order.utils';

/** Who answers for an ordered domain: a DNS zone here, one in an own DNS account or other nameservers. */
@Component({
  selector: 'decabill-domain-order-dns',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    RouterLink,
    FpcAlertComponent,
    FpcFormCheckComponent,
    FpcFormCheckGroupComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
  ],
  templateUrl: './domain-order-dns.component.html',
  host: { class: 'd-block' },
})
export class DomainOrderDnsComponent {
  readonly form = input.required<DomainOrderForm>();
  readonly accounts = input<DomainDnsAccount[]>([]);
  /** The plan only uses own DNS accounts. */
  readonly accountRequired = input(false);

  readonly changed = output<Partial<DomainOrderForm>>();

  readonly accountMissing = computed(() => this.accountRequired() && this.accounts().length === 0);
  readonly nameserversInvalid = computed(
    () => !!this.form().nameservers.trim() && !areOrderNameserversValid(this.form()),
  );
}
