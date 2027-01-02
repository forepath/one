import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  fromNotificationRoutingForm,
  type NotificationRoutingForm,
  toNotificationRoutingForm,
} from '@decabill/notifications-api';
import {
  type CustomerCurrencyBlocker,
  type CustomerProfileResponse,
  type CustomerReferenceItem,
  PROFILES_LIVE_AREAS,
} from '@decabill/profiles-api';
import { OutputLanguageFieldComponent, withOptionalCountry } from '@forepath/decabill/frontend/ui-address-form';
import { DEFAULT_BILLING_CURRENCY, formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import {
  COUNTRIES,
  NotificationRoutingDirective,
  type PaymentSetupReturn,
} from '@forepath/decabill/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcCollapsibleCardComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
  FpcItemCardComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
} from '@forepath/shared/frontend/ui-components';
import { liveReload } from '@forepath/shared/frontend/util-live';
import {
  type ModalSwapState,
  restoreUnderlyingModal,
  swapToOverlayModal,
  watchMutationModalClose,
} from '@forepath/shared/frontend/util-modal-flow';
import { combineLatest, filter, take, tap } from 'rxjs';

import { billingCurrencyLockedLabel } from '../../labels/billing-currency.labels';
import { getVatIdValidationStatusIconClass, getVatIdValidationStatusLabel } from '../../labels/profile-states.labels';
import { CustomerProfileFacade } from '../../state/customer-profile/customer-profile.facade';
import type { CustomerValues } from '../../types/profile-forms.types';
import type { CustomerProfileDto } from '../../types/profile-requests.types';
import { einvoiceSettingsPayload, isEinvoiceEndpointValid } from '../../utils/einvoice-settings.utils';
import { toOwnProfileForm, toOwnProfileValues } from '../../utils/own-profile-form.utils';
import { AutoBillingCardComponent } from '../auto-billing-card/auto-billing-card.component';
import { BillingCurrencyFieldComponent } from '../billing-currency-field/billing-currency-field.component';
import { CustomerReferenceDialogsComponent } from '../customer-reference-dialogs/customer-reference-dialogs.component';
import { CustomerReferencesRegistryComponent } from '../customer-references-registry/customer-references-registry.component';
import { DeliveryPreferenceFieldComponent } from '../delivery-preference-field/delivery-preference-field.component';
import { EinvoiceSettingsFieldsComponent } from '../einvoice-settings-fields/einvoice-settings-fields.component';
import { ProfileConflictDialogComponent } from '../profile-conflict-dialog/profile-conflict-dialog.component';
import { StandingReferenceFieldsComponent } from '../standing-reference-fields/standing-reference-fields.component';

/** People edit their own customer profile, their references and how they pay. */
@Component({
  selector: 'decabill-own-profile-dialog',
  imports: [
    AutoBillingCardComponent,
    BillingCurrencyFieldComponent,
    CustomerReferenceDialogsComponent,
    CustomerReferencesRegistryComponent,
    DeliveryPreferenceFieldComponent,
    EinvoiceSettingsFieldsComponent,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcCollapsibleCardComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    FpcItemCardComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    NotificationRoutingDirective,
    OutputLanguageFieldComponent,
    ProfileConflictDialogComponent,
    StandingReferenceFieldsComponent,
  ],
  templateUrl: './own-profile-dialog.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OwnProfileDialogComponent {
  private readonly facade = inject(CustomerProfileFacade);
  private readonly notify = inject(NotifyService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  /** The dialog steps aside for the one of a reference and comes back afterwards. */
  private readonly swapState: ModalSwapState = { suspended: false };
  readonly open = model(false);
  readonly paymentSetupReturn = input<PaymentSetupReturn | null>(null);
  readonly profile = toSignal(this.facade.getCustomerProfile$(), { initialValue: null });
  readonly isComplete = toSignal(this.facade.isCustomerProfileComplete$(), { initialValue: false });
  readonly isUpdating = toSignal(this.facade.getCustomerProfileUpdating$(), { initialValue: false });
  readonly error = toSignal(this.facade.getCustomerProfileError$(), { initialValue: null });
  readonly conflict = toSignal(this.facade.getCustomerProfileConflict$(), { initialValue: null });
  private readonly savedVersion = toSignal(this.facade.getCustomerProfileSavedVersion$(), { initialValue: null });
  /** As it was when the form was filled. */
  readonly stored = signal<CustomerProfileResponse | null>(null);
  readonly toValues = toOwnProfileValues;
  readonly isRegistryOpen = signal(false);
  readonly registryReload = signal(0);
  readonly referenceCreateOpen = signal(false);
  readonly referenceDetailsOpen = signal(false);
  readonly referenceDetailsItem = signal<CustomerReferenceItem | null>(null);
  readonly countryOptions = inject(COUNTRIES);
  readonly ownReferences = { kind: 'customer' } as const;
  readonly currencyLockedLabel = billingCurrencyLockedLabel();
  readonly formatDate = formatBillingDate;
  readonly isEndpointValid = isEinvoiceEndpointValid;
  readonly vatIconClass = getVatIdValidationStatusIconClass;
  readonly vatLabel = getVatIdValidationStatusLabel;
  form: CustomerProfileDto = {};
  routing: NotificationRoutingForm = toNotificationRoutingForm(null);
  isPostalAvailable = false;
  currency = DEFAULT_BILLING_CURRENCY;
  isCurrencyChangeable = true;
  currencyBlockers: readonly CustomerCurrencyBlocker[] = [];
  private storedCurrency = DEFAULT_BILLING_CURRENCY;
  private isReturning = false;

  constructor() {
    const watched = computed(() => {
      const id = this.profile()?.id;

      return id ? { area: PROFILES_LIVE_AREAS.customers, id } : null;
    });

    // The form is only filled when the dialog opens, so nothing that was typed is lost
    liveReload(watched, () => this.facade.refreshCustomerProfile());
    effect(() => {
      if (this.open()) untracked(() => this.fillWhenLoaded());
    });
    watchMutationModalClose({
      loading$: this.facade.getCustomerProfileUpdating$(),
      error$: this.facade.getCustomerProfileRefusal$(),
      open: this.open,
      destroyRef: this.destroyRef,
      onSuccess: () => this.notify.success($localize`:@@featureSubscriptions-profileSavedToast:Billing profile saved.`),
    });
  }

  readonly readValues = (): CustomerValues => ({
    ...this.form,
    routing: this.routing,
    billingCurrency: this.currency,
  });

  openReferenceCreate(): void {
    this.swapTo(this.referenceCreateOpen);
  }

  openReferenceDetails(item: CustomerReferenceItem): void {
    this.referenceDetailsItem.set(item);
    this.swapTo(this.referenceDetailsOpen);
  }

  onReferenceDialogClosed(): void {
    this.isReturning = this.swapState.suspended;
    restoreUnderlyingModal({ underlyingOpen: this.open, swapState: this.swapState });
  }

  save(): void {
    if (!isEinvoiceEndpointValid(this.form.einvoiceEndpoint)) return;

    const profile = withOptionalCountry({
      ...this.form,
      ...einvoiceSettingsPayload(this.form),
      standingOrderReference: this.form.standingOrderReference?.trim() || null,
      orderReferenceRequired: this.form.orderReferenceRequired === true,
      notificationRouting: fromNotificationRoutingForm(this.routing),
    });
    const version = this.savedVersion() ?? this.stored()?.version;

    if (this.isCurrencyChangeable && this.currency !== this.storedCurrency) {
      this.facade.updateCustomerProfile(profile, version, this.currency);
    } else {
      this.facade.updateCustomerProfile(profile, version);
    }
  }

  /** Goes on with what is saved now, and with my changes if the person wants them. */
  continueWith({ routing, billingCurrency, ...fields }: CustomerValues): void {
    this.fill(this.conflict());
    this.form = fields;
    this.routing = routing;
    this.currency = billingCurrency;
    this.closeConflict();
  }

  /** Back to the form, with everything as it was typed. */
  closeConflict(): void {
    this.facade.clearRefusal();
  }

  private swapTo(overlayOpen: typeof this.referenceCreateOpen): void {
    swapToOverlayModal({ underlyingOpen: this.open, overlayOpen, swapState: this.swapState });
  }

  /** A link can open the dialog before anything is loaded. Saving the empty form would clear the stored profile. */
  private fillWhenLoaded(): void {
    // Back from the dialog of a reference: what was typed stays
    if (this.isReturning) {
      this.isReturning = false;

      return;
    }

    combineLatest([
      this.facade.getCustomerProfile$(),
      this.facade.getCustomerProfileLoading$(),
      this.facade.getCustomerProfileLoaded$(),
    ])
      .pipe(
        tap(([, isLoading, isLoaded]) => {
          if (!isLoaded && !isLoading) this.facade.loadCustomerProfile();
        }),
        filter(([, isLoading, isLoaded]) => isLoaded && !isLoading),
        take(1),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(([profile]) => {
        this.fill(profile);
        this.changeDetector.markForCheck();
      });
  }

  private fill(profile: CustomerProfileResponse | null): void {
    this.stored.set(profile);
    this.form = toOwnProfileForm(profile);
    this.routing = toNotificationRoutingForm(profile?.notificationRouting);
    this.isPostalAvailable = profile?.postalDeliveryAvailable === true;
    this.currency = profile?.effectiveCurrency || DEFAULT_BILLING_CURRENCY;
    this.storedCurrency = this.currency;
    this.isCurrencyChangeable = profile?.currencyChangeable !== false;
    this.currencyBlockers = profile?.currencyBlockers ?? [];
  }
}
