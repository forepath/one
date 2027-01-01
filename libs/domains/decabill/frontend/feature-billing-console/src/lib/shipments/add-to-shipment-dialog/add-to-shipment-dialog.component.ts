import {
  ChangeDetectionStrategy,
  Component,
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
import {
  AdminShipmentsFacade,
  AdminShipmentsService,
  type InventoryWithdrawalRequest,
  normalizeInventoryError,
  type Shipment,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';
import { watchMutationModalClose } from '@forepath/shared/frontend/util-modal-flow';

import { formatInventoryQuantity } from '../../inventory/inventory-labels';
import { DeliveryAddressLinesComponent } from '../../shop/delivery-address-lines/delivery-address-lines.component';

/** Choice of the dialog: an open shipment id, or a new shipment. */
const NEW_SHIPMENT = 'new';

/**
 * Adds an accepted withdrawal request with a delivery address to a shipment: one of the open shipments of the same
 * customer and address (`GET /admin/billing/shipments/for-request/{id}`), or a new one.
 */
@Component({
  selector: 'framework-add-to-shipment-dialog',
  standalone: true,
  imports: [
    DeliveryAddressLinesComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcFormCheckComponent,
    FpcFormCheckGroupComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcSpinnerComponent,
    FpcItemCardComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './add-to-shipment-dialog.component.html',
})
export class AddToShipmentDialogComponent {
  readonly open = model(false);
  readonly request = input<InventoryWithdrawalRequest | null>(null);
  /** The request joined a shipment (the list reloads to show it). */
  readonly added = output<void>();

  private readonly facade = inject(AdminShipmentsFacade);
  private readonly service = inject(AdminShipmentsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  readonly title = $localize`:@@featureShipmentsAdmin-addToShipment:Add to shipment`;
  readonly newShipmentLabel = $localize`:@@featureShipmentsAdmin-newShipment:New shipment`;
  readonly newShipment = NEW_SHIPMENT;

  readonly mutating = toSignal(this.facade.mutating$, { initialValue: false });
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  readonly shipments = signal<Shipment[]>([]);
  readonly loading = signal(false);
  /** Loading the open shipments failed: no choice is offered, so no duplicate open shipment is created. */
  readonly loadError = signal<string | null>(null);
  readonly choice = signal<string>(NEW_SHIPMENT);
  private submitted = false;

  constructor() {
    watchMutationModalClose({
      loading$: this.facade.mutating$,
      error$: this.facade.mutationError$,
      open: this.open,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        if (!this.submitted) return;

        this.submitted = false;
        this.notify.success($localize`:@@featureShipmentsAdmin-addedToast:Added to the shipment.`);
        this.added.emit();
      },
    });

    effect(() => {
      if (!this.open()) return;

      untracked(() => this.load());
    });
  }

  quantityLabel(request: InventoryWithdrawalRequest): string {
    return formatInventoryQuantity(request.quantity, request.article.unit);
  }

  itemCountLabel(shipment: Shipment): string {
    const count = shipment.items.length;

    return count === 1
      ? $localize`:@@featureShipmentsAdmin-oneArticle:1 article`
      : $localize`:@@featureShipmentsAdmin-articleCount:${count}:count: articles`;
  }

  private load(): void {
    const request = this.request();

    this.facade.clearError();
    this.submitted = false;
    this.shipments.set([]);
    this.loadError.set(null);
    this.choice.set(NEW_SHIPMENT);

    if (!request) return;

    this.loading.set(true);
    this.service
      .listForRequest(request.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (shipments) => {
          this.shipments.set(shipments);
          // An open shipment of the same customer and address is the usual target.
          this.choice.set(shipments[0]?.id ?? NEW_SHIPMENT);
          this.loading.set(false);
        },
        error: (error: unknown) => {
          this.loadError.set(normalizeInventoryError(error));
          this.loading.set(false);
        },
      });
  }

  submit(): void {
    const request = this.request();

    if (!request) return;

    const choice = this.choice();

    this.submitted = true;

    if (choice === NEW_SHIPMENT) {
      this.facade.mutate({ kind: 'create', requestIds: [request.id] });
    } else {
      this.facade.mutate({ kind: 'addRequests', id: choice, requestIds: [request.id] });
    }
  }
}
