import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { STORED_SECRET_PLACEHOLDER } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';

import { domainActionLabel, domainAvailabilityLabel } from '../../labels/domain-manager.labels';
import type { DomainAction, DomainCheck } from '../../types/domain-manager.types';
import type { DomainAccountChoice, DomainOrderForm } from '../../types/domain-order.types';
import { isDomainOrderable } from '../../utils/domain-order.utils';

/** What is ordered and where: a free name, a transfer or a domain of an own account. */
@Component({
  selector: 'decabill-domain-order-name',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcFormCheckGroupComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    FpcItemCardComponent,
  ],
  templateUrl: './domain-order-name.component.html',
  host: { class: 'd-block' },
})
export class DomainOrderNameComponent {
  readonly form = input.required<DomainOrderForm>();
  /** Search text; the chosen domain is `form().name`. */
  readonly query = model('');
  readonly accounts = input<DomainAccountChoice[]>([]);
  readonly accountRequired = input(false);
  readonly actions = input<DomainAction[]>([]);
  readonly results = input<DomainCheck[]>([]);
  readonly connectable = input<Array<{ name: string }>>([]);
  readonly checking = input(false);

  readonly accountChosen = output<string>();
  readonly actionChosen = output<DomainAction>();
  readonly checkRequested = output<void>();
  readonly changed = output<Partial<DomainOrderForm>>();

  readonly actionLabel = domainActionLabel;
  readonly availabilityLabel = domainAvailabilityLabel;
  readonly searchPlaceholder = $localize`:@@domain-manager-namePlaceholder:example.com or just example`;
  readonly authCodeStored = computed(() => this.form().authCode === STORED_SECRET_PLACEHOLDER);

  orderable(result: DomainCheck): boolean {
    return isDomainOrderable(this.form().action, result.availability);
  }
}
