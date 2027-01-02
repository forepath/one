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
import {
  type CustomerReferenceScope,
  customerReferencesFormToInput,
  customerReferencesToForm,
  emptyCustomerReferencesForm,
  isCustomerReferencesFormValid,
} from '@decabill/profiles-api';
import {
  type CustomerReferences,
  SubscriptionReferencesService,
  type SubscriptionResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { ReferenceFieldsDirective } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcButtonGroupComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';

import { referencesErrorMessage } from '../references-error.utils';

/**
 * Changes the customer's references of a subscription (e.g. a new purchase order per contract year). They apply to
 * the invoices issued from now on; issued invoices keep theirs.
 */
@Component({
  selector: 'framework-subscription-references-modal',
  standalone: true,
  imports: [
    ReferenceFieldsDirective,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcButtonGroupComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './subscription-references-modal.component.html',
})
export class SubscriptionReferencesModalComponent {
  readonly open = model(false);
  readonly subscriptionId = input<string | null>(null);
  readonly references = input<CustomerReferences | null | undefined>(null);
  readonly scope = input.required<CustomerReferenceScope>();
  readonly saved = output<SubscriptionResponse>();

  private readonly service = inject(SubscriptionReferencesService);
  private readonly destroyRef = inject(DestroyRef);

  readonly form = signal(emptyCustomerReferencesForm());
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly valid = computed(() => isCustomerReferencesFormValid(this.form()) && !!this.subscriptionId());

  constructor() {
    effect(() => {
      if (!this.open()) return;

      const references = this.references();

      untracked(() => {
        this.form.set(customerReferencesToForm(references));
        this.error.set(null);
      });
    });
  }

  save(): void {
    const subscriptionId = this.subscriptionId();

    if (!subscriptionId || !this.valid() || this.saving()) return;

    this.saving.set(true);
    this.error.set(null);

    const references = customerReferencesFormToInput(this.form());

    (this.scope().kind === 'admin'
      ? this.service.updateForCustomer(subscriptionId, references)
      : this.service.updateOwn(subscriptionId, references)
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (subscription) => {
          this.saving.set(false);
          this.open.set(false);
          this.saved.emit(subscription);
        },
        error: (error: unknown) => {
          this.saving.set(false);
          this.error.set(referencesErrorMessage(error));
        },
      });
  }
}
