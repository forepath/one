import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { COUNTRIES } from '@forepath/decabill/frontend/util-contributor-host';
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
import { NOTIFY } from '@forepath/shared/frontend/util-contributor-ui';

import { DomainManagerFacade } from '../../state/domain-manager/domain-manager.facade';
import type { DomainContact, DomainContactField, DomainContactInput } from '../../types/domain-manager.types';
import type { DomainCustomerProfile } from '../../types/domain-order.types';
import {
  createDomainContactForm,
  isDomainContactValid,
  isDomainPhone,
  prefillDomainContact,
  toDomainContactForm,
  toDomainContactInput,
} from '../../utils/domain-contacts.utils';

/** Create / edit dialog of a domain contact. New contacts start with the customer's own details. */
@Component({
  selector: 'decabill-domain-contact-modal',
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
  private readonly facade = inject(DomainManagerFacade);
  private readonly notify = inject(NOTIFY);

  readonly open = model(false);
  /** Contact to edit; null creates a new one. */
  readonly contact = input<DomainContact | null>(null);
  /** Details the chosen domain ending asks for. */
  readonly fields = input<readonly DomainContactField[]>([]);
  readonly saved = output<DomainContact>();

  readonly countries = inject(COUNTRIES);
  readonly phoneHint = $localize`:@@domain-manager-phoneHint:With the country code, for example +49 30 123456`;
  readonly phoneError = $localize`:@@domain-manager-phoneError:Enter the number with its country code.`;
  readonly title = computed(() =>
    this.contact()
      ? $localize`:@@domain-manager-editContact:Edit contact`
      : $localize`:@@domain-manager-addContact:Add contact`,
  );

  readonly form = signal<DomainContactInput>(createDomainContactForm());
  readonly saving = toSignal(this.facade.busy$('contactForm'), { initialValue: false });
  readonly error = signal<string | null>(null);

  readonly missingFields = computed(() =>
    this.fields().some((field) => field.required && !this.form().extra?.[field.key]?.trim()),
  );
  readonly valid = computed(() => isDomainContactValid(this.form()) && !this.missingFields());
  readonly phoneInvalid = computed(() => !!this.form().phone.trim() && !isDomainPhone(this.form().phone));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.facade.closeView('contactForm'));
    effect(() => {
      if (!this.open()) return;

      const contact = this.contact();

      untracked(() => {
        this.error.set(null);
        this.form.set(contact ? toDomainContactForm(contact) : createDomainContactForm());

        if (!contact) this.facade.load({ kind: 'profile' }, { silent: true });
      });
    });
    this.facade
      .loaded$('profile')
      .pipe(takeUntilDestroyed())
      .subscribe((profile) => this.prefill(profile));
    this.facade
      .changed$('saveContact')
      .pipe(takeUntilDestroyed())
      .subscribe((contact) => {
        this.open.set(false);
        this.notify.success($localize`:@@domain-manager-contactSaved:Contact saved.`);
        this.saved.emit(contact);
      });
    this.facade
      .refused$('contactForm')
      .pipe(takeUntilDestroyed())
      .subscribe(({ message }) => this.error.set(message));
  }

  set(change: Partial<DomainContactInput>): void {
    this.form.update((form) => ({ ...form, ...change }));
  }

  setExtra(key: string, value: string): void {
    this.form.update((form) => ({ ...form, extra: { ...form.extra, [key]: value } }));
  }

  submit(): void {
    if (!this.valid() || this.saving()) return;

    this.error.set(null);
    this.facade.change({
      kind: 'saveContact',
      contactId: this.contact()?.id ?? null,
      input: toDomainContactInput(this.form()),
    });
  }

  /** The customer's own details, unless something was typed before they arrived. */
  private prefill(profile: DomainCustomerProfile): void {
    const form = this.form();

    if (!this.open() || this.contact() || form.firstName || form.lastName || form.street) return;

    this.form.set(prefillDomainContact(form, profile));
  }
}
