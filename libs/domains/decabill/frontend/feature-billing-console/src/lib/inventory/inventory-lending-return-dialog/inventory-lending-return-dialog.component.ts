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
  InventoryFacade,
  type InventoryCompartment,
  type InventoryLending,
  type InventoryMutation,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { watchMutationModalClose } from '@forepath/shared/frontend/util-modal-flow';

import { InventoryCompartmentSelectComponent } from '../inventory-compartment-select/inventory-compartment-select.component';
import { formatInventoryQuantity, inventoryUnitLabel } from '../inventory-labels';
import { InventoryLocationChipComponent } from '../inventory-location-chip/inventory-location-chip.component';
import { type InventoryMutationKind, watchInventoryModalSuccess } from '../inventory-mutation-feedback';
import { InventoryReferenceSelectComponent } from '../inventory-reference-select/inventory-reference-select.component';
import {
  InventorySerialInputComponent,
  type InventorySerialSelection,
} from '../inventory-serial-input/inventory-serial-input.component';

/**
 * Returns all or part of a lending into a compartment (document `RTN-…`). The lending's own compartment is the
 * default target; serial-tracked lendings name the units coming back (only units of this lending are accepted).
 */
@Component({
  selector: 'framework-inventory-lending-return-dialog',
  standalone: true,
  imports: [
    FpcItemCardComponent,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    InventoryCompartmentSelectComponent,
    InventoryLocationChipComponent,
    InventoryReferenceSelectComponent,
    InventorySerialInputComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory-lending-return-dialog.component.html',
})
export class InventoryLendingReturnDialogComponent {
  readonly open = model(false);
  readonly lending = input<InventoryLending | null>(null);

  private readonly facade = inject(InventoryFacade);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);

  readonly title = $localize`:@@featureInventoryReturn-title:Return lending`;
  readonly mutating = signal(false);
  readonly error = signal<string | null>(null);
  readonly target = signal<{ id: string; code: string; warehouseCode: string } | null>(null);
  readonly serialText = signal('');
  readonly serialSelection = signal<InventorySerialSelection>({ serialNumbers: [], tokens: [], valid: true });
  quantity: number | null = null;
  reference = '';
  note = '';

  readonly unitLabel = computed(() => inventoryUnitLabel(this.lending()?.article.unit));
  readonly outstandingLabel = computed(() => {
    const lending = this.lending();

    return lending
      ? $localize`:@@featureInventoryReturn-outstanding:${formatInventoryQuantity(lending.outstandingQuantity, lending.article.unit)}:quantity: on loan`
      : '';
  });

  /** The write this component started last (names its success toast). */
  private lastMutationKind: InventoryMutationKind | null = null;

  constructor() {
    watchInventoryModalSuccess({
      loading$: this.facade.mutating$,
      error$: this.facade.mutationError$,
      open: this.open,
      kind: () => this.lastMutationKind,
      notify: this.notify,
      destroyRef: this.destroyRef,
    });
    watchMutationModalClose({
      loading$: this.facade.mutating$,
      error$: this.facade.mutationError$,
      open: this.open,
      destroyRef: this.destroyRef,
    });
    this.facade.mutating$.pipe(takeUntilDestroyed()).subscribe((mutating) => this.mutating.set(mutating));
    this.facade.mutationError$.pipe(takeUntilDestroyed()).subscribe((error) => this.error.set(error));

    effect(() => {
      if (!this.open()) return;

      untracked(() => {
        const lending = this.lending();

        this.facade.clearError();
        this.target.set(
          lending?.source
            ? {
                id: lending.source.compartmentId,
                code: lending.source.compartmentCode,
                warehouseCode: lending.source.warehouseCode,
              }
            : null,
        );
        this.serialText.set('');
        this.quantity = lending && !lending.article.serialTracking ? lending.outstandingQuantity : null;
        this.reference = '';
        this.note = '';
      });
    });
  }

  toTarget(compartment: InventoryCompartment): { id: string; code: string; warehouseCode: string } {
    return { id: compartment.id, code: compartment.code, warehouseCode: compartment.warehouseCode };
  }

  private quantityToReturn(): number {
    const lending = this.lending();

    return lending?.article.serialTracking ? this.serialSelection().serialNumbers.length : Number(this.quantity);
  }

  canSubmit(): boolean {
    const lending = this.lending();
    const quantity = this.quantityToReturn();

    return (
      Boolean(lending && this.target()) &&
      Number.isFinite(quantity) &&
      quantity > 0 &&
      quantity <= (lending?.outstandingQuantity ?? 0) &&
      (!lending?.article.serialTracking || this.serialSelection().valid)
    );
  }

  submit(): void {
    const lending = this.lending();

    if (!lending || !this.canSubmit()) return;

    this.mutate({
      kind: 'returnLending',
      id: lending.id,
      dto: {
        targetCompartmentId: this.target()!.id,
        quantity: this.quantityToReturn(),
        ...(lending.article.serialTracking ? { serialNumbers: this.serialSelection().tokens } : {}),
        reference: this.reference || null,
        note: this.note || null,
      },
    });
  }

  private mutate(mutation: InventoryMutation): void {
    this.lastMutationKind = mutation.kind;
    this.facade.mutate(mutation);
  }
}
