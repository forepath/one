import { AsyncPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { OWN_CUSTOMER } from '@decabill/profiles-api';
import {
  mutateDeliveryAddressSuccess,
  ShopFacade,
  type DeliveryAddress,
  type DeliveryAddressInput,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  AddressFormComponent,
  type AddressValue,
  isAddressComplete,
} from '@forepath/decabill/frontend/ui-address-form';
import { offeredToken } from '@forepath/decabill/frontend/util-contributor-host';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcSpinnerComponent,
  FpcItemCardComponent,
} from '@forepath/shared/frontend/ui-components';
import {
  restoreUnderlyingModal,
  swapToOverlayModal,
  type ModalSwapState,
} from '@forepath/shared/frontend/util-modal-flow';
import { filter, take } from 'rxjs';

import {
  BILLING_COUNTRY_OPTIONS,
  DEFAULT_BILLING_COUNTRY_CODE,
  type BillingCountryOption,
} from '../../billing-country-options';
import { DeliveryAddressLinesComponent } from '../delivery-address-lines/delivery-address-lines.component';

/** Form model of one delivery address (strings, as the inputs bind them). */
interface DeliveryAddressForm extends AddressValue {
  label: string;
  recipientName: string;
  company: string;
  phone: string;
  isDefault: boolean;
}

type DeliveryAddressesView = 'list' | 'form';

function emptyForm(isDefault: boolean): DeliveryAddressForm {
  return {
    label: '',
    recipientName: '',
    company: '',
    addressLine1: '',
    addressLine2: '',
    postalCode: '',
    city: '',
    state: '',
    country: DEFAULT_BILLING_COUNTRY_CODE,
    phone: '',
    isDefault,
  };
}

function optionalText(value: string): string | null {
  const trimmed = value.trim();

  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Manager of the customer's saved delivery addresses (Orders page card, article order modal, plan order wizard,
 * overview): list with the default badge, add / edit form (prefill from the billing profile), set default, delete
 * (a confirm dialog swapped in for this one and swapped back when it closes, so no dialogs stack). Emits `closed` when the dialog closed (callers
 * that swapped another modal away restore it then).
 */
@Component({
  selector: 'framework-delivery-addresses-modal',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AddressFormComponent,
    FpcItemCardComponent,
    DeliveryAddressLinesComponent,
    AsyncPipe,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcSpinnerComponent,
    FpcEmptyStateComponent,
  ],
  templateUrl: './delivery-addresses-modal.component.html',
})
export class DeliveryAddressesModalComponent {
  private readonly shopFacade = inject(ShopFacade);
  private readonly customerProfileFacade = inject(offeredToken(OWN_CUSTOMER));
  private readonly destroyRef = inject(DestroyRef);

  readonly open = model(false);
  readonly closed = output<void>();

  readonly addresses = toSignal(this.shopFacade.deliveryAddresses$, { initialValue: [] as DeliveryAddress[] });
  readonly loading$ = this.shopFacade.deliveryAddressesLoading$;
  readonly saving = toSignal(this.shopFacade.deliveryAddressSaving$, { initialValue: false });
  readonly error$ = this.shopFacade.deliveryAddressesError$;
  readonly customerProfile = toSignal(this.customerProfileFacade.profile$, { initialValue: null });

  readonly countryOptions: BillingCountryOption[] = BILLING_COUNTRY_OPTIONS;

  readonly view = signal<DeliveryAddressesView>('list');
  /** Address being edited; null while adding a new one. */
  readonly editingId = signal<string | null>(null);
  /** Address waiting in the delete confirm dialog (swapped in for this modal). */
  readonly pendingDelete = signal<DeliveryAddress | null>(null);
  readonly deleteConfirmOpen = signal(false);
  readonly pendingDeleteTitle = computed(() => {
    const address = this.pendingDelete();

    return address ? this.addressTitle(address) : null;
  });
  private readonly deleteSwap: ModalSwapState = { suspended: false };
  form: DeliveryAddressForm = emptyForm(false);

  readonly modalTitle = computed(() =>
    this.view() === 'form'
      ? this.editingId()
        ? $localize`:@@featureShop-editDeliveryAddressTitle:Edit delivery address`
        : $localize`:@@featureShop-addDeliveryAddressTitle:Add delivery address`
      : $localize`:@@featureShop-deliveryAddressesTitle:Delivery addresses`,
  );

  constructor() {
    let wasOpen = false;

    effect(() => {
      const isOpen = this.open();

      untracked(() => {
        if (isOpen && !wasOpen) {
          this.onOpened();
        }

        wasOpen = isOpen;
      });
    });

    this.shopFacade.deliveryAddressMutated$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((action) => {
      if (action.type === mutateDeliveryAddressSuccess.type && this.open()) {
        this.backToList();
      }
    });
  }

  addressTitle(address: DeliveryAddress): string {
    return address.label?.trim() || address.recipientName;
  }

  startAdd(): void {
    this.editingId.set(null);
    this.form = emptyForm(this.addresses().length === 0);
    this.view.set('form');
  }

  startEdit(address: DeliveryAddress): void {
    this.editingId.set(address.id);
    this.form = {
      label: address.label ?? '',
      recipientName: address.recipientName ?? '',
      company: address.company ?? '',
      addressLine1: address.addressLine1 ?? '',
      addressLine2: address.addressLine2 ?? '',
      postalCode: address.postalCode ?? '',
      city: address.city ?? '',
      state: address.state ?? '',
      country: address.country?.trim() || DEFAULT_BILLING_COUNTRY_CODE,
      phone: address.phone ?? '',
      isDefault: address.isDefault,
    };
    this.view.set('form');
  }

  backToList(): void {
    this.view.set('list');
    this.editingId.set(null);
    this.form = emptyForm(false);
  }

  /** Prefills the form from the billing profile (name, company, address, phone). */
  copyFromBillingProfile(): void {
    const profile = this.customerProfile();

    if (!profile) {
      return;
    }

    const recipientName = [profile.firstName, profile.lastName]
      .map((part) => (part ?? '').trim())
      .filter((part) => part.length > 0)
      .join(' ');

    this.form = {
      ...this.form,
      recipientName: recipientName || this.form.recipientName,
      company: profile.company ?? '',
      addressLine1: profile.addressLine1 ?? '',
      addressLine2: profile.addressLine2 ?? '',
      postalCode: profile.postalCode ?? '',
      city: profile.city ?? '',
      state: profile.state ?? '',
      country: profile.country?.trim() || this.form.country || DEFAULT_BILLING_COUNTRY_CODE,
      phone: profile.phone ?? '',
    };
  }

  canCopyFromBillingProfile(): boolean {
    const profile = this.customerProfile();

    return Boolean(profile?.addressLine1?.trim() || profile?.city?.trim());
  }

  isFormValid(): boolean {
    return this.form.recipientName.trim() !== '' && isAddressComplete(this.form);
  }

  patchAddress(address: AddressValue): void {
    this.form = { ...this.form, ...address };
  }

  submit(): void {
    if (!this.isFormValid() || this.saving()) {
      return;
    }

    const dto: DeliveryAddressInput = {
      label: optionalText(this.form.label),
      recipientName: this.form.recipientName.trim(),
      company: optionalText(this.form.company),
      addressLine1: this.form.addressLine1.trim(),
      addressLine2: optionalText(this.form.addressLine2),
      postalCode: this.form.postalCode.trim(),
      city: this.form.city.trim(),
      state: optionalText(this.form.state),
      country: this.form.country.trim(),
      phone: optionalText(this.form.phone),
      isDefault: this.form.isDefault,
    };
    const id = this.editingId();

    if (id) {
      this.shopFacade.updateDeliveryAddress(id, dto);
    } else {
      this.shopFacade.createDeliveryAddress(dto);
    }
  }

  setDefault(address: DeliveryAddress): void {
    if (address.isDefault || this.saving()) {
      return;
    }

    this.shopFacade.setDefaultDeliveryAddress(address.id);
  }

  /** Swaps this modal for the delete confirm dialog; {@link onDeleteConfirmOpenChange} swaps it back. */
  requestDelete(address: DeliveryAddress): void {
    if (this.saving()) {
      return;
    }

    this.pendingDelete.set(address);
    swapToOverlayModal({
      underlyingOpen: this.open,
      overlayOpen: this.deleteConfirmOpen,
      swapState: this.deleteSwap,
    });
  }

  confirmDelete(): void {
    const address = this.pendingDelete();

    if (!address || this.saving()) {
      return;
    }

    this.shopFacade.deleteDeliveryAddress(address.id);
  }

  /** The confirm dialog closed (deleted, kept or dismissed): back to the address list. */
  onDeleteConfirmOpenChange(isOpen: boolean): void {
    this.deleteConfirmOpen.set(isOpen);

    if (isOpen) {
      return;
    }

    this.pendingDelete.set(null);
    restoreUnderlyingModal({ underlyingOpen: this.open, swapState: this.deleteSwap });
  }

  onModalClosed(): void {
    this.backToList();
    this.closed.emit();
  }

  private onOpened(): void {
    this.backToList();
    this.shopFacade.loadDeliveryAddresses();

    // The prefill needs the billing profile; load it once when the store has none yet.
    this.customerProfileFacade.profile$
      .pipe(
        take(1),
        filter((profile) => !profile),
      )
      .subscribe(() => this.customerProfileFacade.load());
  }
}
