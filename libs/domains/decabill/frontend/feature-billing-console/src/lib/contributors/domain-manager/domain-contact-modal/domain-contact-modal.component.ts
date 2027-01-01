import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { CustomerProfileService } from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { BILLING_COUNTRY_OPTIONS } from '../../../billing-country-options';
import { domainErrorMessage } from '../domain-manager.errors';
import type { DomainContact, DomainContactField, DomainContactInput } from '../domain-manager.types';
import { RegisteredDomainsService } from '../registered-domains.service';
import {
  domainContactValid,
  emptyDomainContact,
  isDomainPhone,
  normalizeDomainPhone,
} from '../registered-domains.util';

/** Create / edit dialog of a domain contact. New contacts start with the customer's own details. */
@Component({
  selector: 'framework-domain-contact-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcFormCheckGroupComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  templateUrl: './domain-contact-modal.component.html',
})
export class DomainContactModalComponent {
  private readonly service = inject(RegisteredDomainsService);
  private readonly profiles = inject(CustomerProfileService);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  /** Contact to edit; null creates a new one. */
  readonly contact = input<DomainContact | null>(null);
  /** Details the chosen domain ending asks for. */
  readonly fields = input<readonly DomainContactField[]>([]);
  readonly saved = output<DomainContact>();

  readonly countries = BILLING_COUNTRY_OPTIONS;
  readonly phoneHint = $localize`:@@featureDomains-phoneHint:With the country code, for example +49 30 123456`;
  readonly phoneError = $localize`:@@featureDomains-phoneError:Enter the number with its country code.`;
  readonly title = computed(() =>
    this.contact()
      ? $localize`:@@featureDomains-editContact:Edit contact`
      : $localize`:@@featureDomains-addContact:Add contact`,
  );

  readonly form = signal<DomainContactInput>(emptyDomainContact());
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  /** Fields of the ending, plus stored ones it does not ask for (kept when saving). */
  readonly missingFields = computed(() =>
    this.fields().some((field) => field.required && !this.form().extra?.[field.key]?.trim()),
  );
  readonly valid = computed(() => domainContactValid(this.form()) && !this.missingFields());
  readonly phoneInvalid = computed(() => !!this.form().phone.trim() && !isDomainPhone(this.form().phone));

  constructor() {
    effect(() => {
      if (!this.open()) return;

      const contact = this.contact();

      untracked(() => {
        this.error.set(null);
        this.form.set(contact ? toForm(contact) : emptyDomainContact());

        if (!contact) this.prefill();
      });
    });
  }

  set(change: Partial<DomainContactInput>): void {
    this.form.update((form) => ({ ...form, ...change }));
  }

  setExtra(key: string, value: string): void {
    this.form.update((form) => ({ ...form, extra: { ...form.extra, [key]: value } }));
  }

  submit(): void {
    if (!this.valid() || this.saving()) return;

    const contact = this.contact();
    const form = this.form();
    const input: DomainContactInput = {
      ...form,
      label: form.label?.trim() || undefined,
      organization: form.type === 'organization' ? form.organization?.trim() || null : null,
      state: form.state?.trim() || null,
      phone: normalizeDomainPhone(form.phone),
      email: form.email.trim(),
    };

    this.saving.set(true);
    this.error.set(null);
    (contact ? this.service.updateContact(contact.id, input) : this.service.createContact(input))
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.saving.set(false);
          this.open.set(false);
          this.notify.success($localize`:@@featureDomains-contactSaved:Contact saved.`);
          this.saved.emit(result);
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.error.set(domainErrorMessage(error));
        },
      });
  }

  /** The customer's own details, unless something was typed before they arrived. */
  private prefill(): void {
    this.profiles
      .getCustomerProfile()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (profile) => {
          const form = this.form();

          if (!this.open() || this.contact() || form.firstName || form.lastName || form.street) return;

          this.form.set({
            ...form,
            type: profile.company ? 'organization' : 'person',
            organization: profile.company ?? '',
            firstName: profile.firstName ?? '',
            lastName: profile.lastName ?? '',
            street: [profile.addressLine1, profile.addressLine2].filter(Boolean).join(', '),
            postalCode: profile.postalCode ?? '',
            city: profile.city ?? '',
            state: profile.state ?? '',
            countryCode: profile.country || form.countryCode,
            phone: profile.phone ?? '',
            email: profile.email ?? '',
          });
        },
        error: () => undefined,
      });
  }
}

function toForm(contact: DomainContact): DomainContactInput {
  return {
    label: contact.label,
    type: contact.type,
    organization: contact.organization ?? '',
    firstName: contact.firstName,
    lastName: contact.lastName,
    street: contact.street,
    postalCode: contact.postalCode,
    city: contact.city,
    state: contact.state ?? '',
    countryCode: contact.countryCode,
    phone: contact.phone,
    email: contact.email,
    extra: { ...contact.extra },
  };
}
