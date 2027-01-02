import { ChangeDetectionStrategy, Component, input, model, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcFormSwitchComponent,
  FpcInputGroupComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';

import { DOMAIN_ROLE_LABELS } from '../../labels/domain-manager.labels';
import type { DomainContact, DomainContactField, DomainContactRole } from '../../types/domain-manager.types';
import type { DomainContactRequest, DomainOrderForm } from '../../types/domain-order.types';

/** Owner and other contacts of an ordered domain. */
@Component({
  selector: 'decabill-domain-order-contacts',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcFormSwitchComponent,
    FpcInputGroupComponent,
    FpcItemCardComponent,
  ],
  templateUrl: './domain-order-contacts.component.html',
  host: { class: 'd-block' },
})
export class DomainOrderContactsComponent {
  readonly form = input.required<DomainOrderForm>();
  readonly contacts = input<DomainContact[]>([]);
  /** Details of the owner that the domain ending asks for. */
  readonly missingFields = input<DomainContactField[]>([]);
  readonly privacyOffered = input(false);
  readonly otherContacts = model(false);

  /** A contact has to be added or completed. */
  readonly contactRequested = output<DomainContactRequest>();
  readonly changed = output<Partial<DomainOrderForm>>();

  readonly roleFields = (['admin', 'tech', 'billing'] as const).map((key) => ({
    key,
    label: DOMAIN_ROLE_LABELS[key],
  }));

  requestOwner(): void {
    const contact = this.contacts().find(({ id }) => id === this.form().owner) ?? null;

    this.contactRequested.emit({ role: 'owner', contact });
  }

  setRole(role: DomainContactRole, contactId: string): void {
    this.changed.emit({ [role]: contactId });
  }

  toggleOtherContacts(isOn: boolean): void {
    this.otherContacts.set(isOn);

    if (!isOn) this.changed.emit({ admin: '', tech: '', billing: '' });
  }
}
