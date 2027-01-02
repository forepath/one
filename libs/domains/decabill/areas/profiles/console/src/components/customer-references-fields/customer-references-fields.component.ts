import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  CUSTOMER_REFERENCE_MAX_LENGTH,
  type CustomerReferenceScope,
  type CustomerReferencesForm,
  emptyCustomerReferencesForm,
} from '@decabill/profiles-api';
import {
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
} from '@forepath/shared/frontend/ui-components';

import { CustomerReferencesFacade } from '../../state/customer-references/customer-references.facade';

/** How many recently used order references are offered. */
const SUGGESTION_LIMIT = 6;

/**
 * The customer's references of an order or document ("your reference"): purchase order with its date, contract,
 * project and buyer reference (BT-10 override). With `suggestionScope` the recently used purchase orders of the
 * customer are offered for reuse.
 */
@Component({
  selector: 'decabill-customer-references-fields',
  standalone: true,
  imports: [FormsModule, FpcButtonComponent, FpcFormFieldComponent, FpcFormControlComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customer-references-fields.component.html',
})
export class CustomerReferencesFieldsComponent {
  /** Control id prefix (unique per page). */
  readonly prefix = input('references');
  readonly disabled = input(false);
  /** The order reference is mandatory (offer / profile setting). */
  readonly requireOrderReference = input(false);
  /** Show contract, project and buyer reference too (else only the purchase order and its date). */
  readonly extended = input(true);
  /** Whose registry offers suggestions; null: no suggestions. */
  readonly suggestionScope = input<CustomerReferenceScope | null>(null);

  readonly value = model<CustomerReferencesForm>(emptyCustomerReferencesForm());

  private readonly references = inject(CustomerReferencesFacade);
  private readonly destroyRef = inject(DestroyRef);

  readonly maxLength = CUSTOMER_REFERENCE_MAX_LENGTH;
  readonly suggestions = signal<Array<{ value: string; issuedOn: string | null }>>([]);
  readonly visibleSuggestions = computed(() => {
    const current = this.value().orderReference.trim().toLowerCase();

    return this.suggestions().filter((entry) => entry.value.toLowerCase() !== current);
  });
  readonly orderReferenceMissing = computed(() => this.requireOrderReference() && !this.value().orderReference.trim());

  readonly orderReferenceHint = computed(() =>
    this.requireOrderReference()
      ? $localize`:@@featureCustomerReferences-orderReferenceRequiredHint:Required: the purchase order number of the customer.`
      : $localize`:@@featureCustomerReferences-orderReferenceHint:Purchase order number of the customer, printed on the order confirmation and the invoices.`,
  );

  constructor() {
    effect(() => {
      const scope = this.suggestionScope();

      untracked(() => this.loadSuggestions(scope));
    });
  }

  update(field: keyof CustomerReferencesForm, value: string): void {
    this.value.update((current) => ({ ...current, [field]: value ?? '' }));
  }

  useSuggestion(entry: { value: string; issuedOn: string | null }): void {
    this.value.update((current) => ({
      ...current,
      orderReference: entry.value,
      orderDate: entry.issuedOn ?? current.orderDate,
    }));
  }

  private loadSuggestions(scope: CustomerReferenceScope | null): void {
    if (!scope) {
      this.suggestions.set([]);

      return;
    }

    this.references
      .list(scope, { kind: 'order', limit: SUGGESTION_LIMIT })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (page) =>
          this.suggestions.set(page.items.map((item) => ({ value: item.value, issuedOn: item.issuedOn }))),
        // Suggestions are a convenience; the fields work without them.
        error: () => this.suggestions.set([]),
      });
  }
}
