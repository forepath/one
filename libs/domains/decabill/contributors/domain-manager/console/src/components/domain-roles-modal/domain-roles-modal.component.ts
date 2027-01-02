import { ChangeDetectionStrategy, Component, effect, input, model, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { DOMAIN_CONTACTS_PAGE } from '../../constants/domain-manager.constants';
import { DOMAIN_CHANGE_CONTACTS_LABEL, DOMAIN_ROLE_LABELS } from '../../labels/domain-manager.labels';
import type {
  DomainContact,
  DomainContactRole,
  DomainContactRoles,
  RegisteredDomain,
} from '../../types/domain-manager.types';

/** Chooses the owner and the other contacts of a domain. */
@Component({
  selector: 'decabill-domain-roles-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    RouterLink,
  ],
  templateUrl: './domain-roles-modal.component.html',
})
export class DomainRolesModalComponent {
  readonly open = model(false);
  readonly domain = input.required<RegisteredDomain>();
  /** Contacts of the domain's customer. */
  readonly contacts = input.required<DomainContact[]>();
  readonly adminMode = input(false);
  readonly busy = input(false);
  readonly error = input<string | null>(null);

  readonly submitted = output<DomainContactRoles>();

  readonly title = DOMAIN_CHANGE_CONTACTS_LABEL;
  readonly contactsLink = DOMAIN_CONTACTS_PAGE;
  readonly roleFields = (['owner', 'admin', 'tech', 'billing'] as const).map((key) => ({
    key,
    label: DOMAIN_ROLE_LABELS[key],
  }));
  /** Empty ones other than the owner use the owner. */
  readonly roles = signal<Record<DomainContactRole, string>>({ owner: '', admin: '', tech: '', billing: '' });

  constructor() {
    effect(() => {
      if (this.open()) untracked(() => this.reset());
    });
  }

  setRole(role: DomainContactRole, contactId: string): void {
    this.roles.update((roles) => ({ ...roles, [role]: contactId }));
  }

  submit(): void {
    const { owner, admin, tech, billing } = this.roles();

    if (!owner) return;

    this.submitted.emit({
      ownerContactId: owner,
      adminContactId: admin || null,
      techContactId: tech || null,
      billingContactId: billing || null,
    });
  }

  private reset(): void {
    const { owner, admin, tech, billing } = this.domain().contacts;

    this.roles.set({ owner: owner ?? '', admin: admin ?? '', tech: tech ?? '', billing: billing ?? '' });
  }
}
