import { CommonModule } from '@angular/common';
import {
  type WritableSignal,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
  ChangeDetectionStrategy,
  forwardRef,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterOutlet } from '@angular/router';
import { type NotificationRoutingForm, toNotificationRoutingForm } from '@decabill/notifications-api';
import {
  type AdminCustomerProfileListItem,
  type CustomerCurrencyBlocker,
  type CustomerReferenceItem,
  type CustomerReferenceScope,
  type ProfileTrustScore,
  type AdminCustomerProfileDetail,
  PROFILES_LIVE_AREAS,
} from '@decabill/profiles-api';
import { formatBillingDate, DEFAULT_BILLING_CURRENCY } from '@forepath/decabill/frontend/ui-billing-format';
import { DB_DL_DELETE, dbBulkSummary } from '@forepath/decabill/frontend/ui-texts';
import {
  CONSOLE_CAPABILITIES,
  COUNTRIES,
  LinkedDocumentsDirective,
} from '@forepath/decabill/frontend/util-contributor-host';
import { AuthenticationFacade, type UserResponseDto } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  fpcServerPaging,
  FpcAlertComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  fpcRunBulk,
  FpcTableCellDirective,
  FpcCollapsibleCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { liveReload } from '@forepath/shared/frontend/util-live';
import {
  showModal,
  watchMutationModalClose,
  type ModalSwapState,
  restoreUnderlyingModal,
  swapToOverlayModal,
} from '@forepath/shared/frontend/util-modal-flow';
import { type Observable, firstValueFrom, Subject } from 'rxjs';

import { BillingCurrencyFieldComponent } from '../../components/billing-currency-field/billing-currency-field.component';
import { CustomDataDialogComponent } from '../../components/custom-data-dialog/custom-data-dialog.component';
import { CustomerCreateDialogComponent } from '../../components/customer-create-dialog/customer-create-dialog.component';
import { CustomerProfileFieldsComponent } from '../../components/customer-profile-fields/customer-profile-fields.component';
import { CustomerReferenceDialogsComponent } from '../../components/customer-reference-dialogs/customer-reference-dialogs.component';
import { CustomerReferencesRegistryComponent } from '../../components/customer-references-registry/customer-references-registry.component';
import { CustomerTrustDialogComponent } from '../../components/customer-trust-dialog/customer-trust-dialog.component';
import { ProfileConflictDialogComponent } from '../../components/profile-conflict-dialog/profile-conflict-dialog.component';
import {
  PROFILE_DETAIL_HOST,
  type ProfileDetailHost,
  type ProfileHostAction,
  type ProfileMutationEvent,
} from '../../constants/profile-detail-host.tokens';
import { billingCurrencyLockedLabel } from '../../labels/billing-currency.labels';
import { debtorNumberLabel } from '../../labels/datev-number.labels';
import { AdminCustomerProfilesFacade } from '../../state/admin-customer-profiles/admin-customer-profiles.facade';
import { CustomerDetailsFacade } from '../../state/customer-details/customer-details.facade';
import type { CustomDataChange, StoredCustomData } from '../../types/custom-data.types';
import type { CustomerProfileForm, CustomerValues } from '../../types/profile-forms.types';
import type { CreateAdminCustomerProfileDto } from '../../types/profile-requests.types';
import {
  customerValues,
  emptyCustomerForm,
  toCustomerValues,
  toCustomerForm,
  toCustomerRequest,
} from '../../utils/customer-form.utils';
import { customerColumns, customerRowMenu, customerTitle } from '../../utils/customer-list.utils';
import { isEinvoiceEndpointValid } from '../../utils/einvoice-settings.utils';

@Component({
  selector: 'decabill-admin-customer-profiles-page',
  standalone: true,
  imports: [
    BillingCurrencyFieldComponent,
    CommonModule,
    CustomDataDialogComponent,
    CustomerCreateDialogComponent,
    CustomerProfileFieldsComponent,
    CustomerReferenceDialogsComponent,
    CustomerReferencesRegistryComponent,
    CustomerTrustDialogComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcCollapsibleCardComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcTableCellDirective,
    LinkedDocumentsDirective,
    ProfileConflictDialogComponent,
    RouterOutlet,
  ],
  providers: [{ provide: PROFILE_DETAIL_HOST, useExisting: forwardRef(() => AdminCustomerProfilesPageComponent) }],
  templateUrl: './admin-customer-profiles-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './admin-customer-profiles-page.component.scss',
})
export class AdminCustomerProfilesPageComponent implements OnInit, ProfileDetailHost {
  private readonly detailRouter = inject(Router);
  private readonly notify = inject(NotifyService);
  /** A profile detail page (child route) is shown instead of the list; the modals stay available for it. */
  readonly detailActive = signal(false);
  readonly profileMutations = new Subject<ProfileMutationEvent>();
  /** Profile of the last row / detail action, announced with the mutation it led to. */
  private actionProfileId: string | null = null;
  readonly createModalOpen = signal(false);
  readonly editModalOpen = signal(false);
  /** Reference registry card: open state kept across the dialog swap (the profile modal re-renders its content). */
  readonly referenceRegistryOpen = signal(false);
  readonly referenceRegistryReload = signal(0);
  readonly referenceCreateOpen = signal(false);
  readonly referenceDetailsOpen = signal(false);
  readonly referenceDetailsItem = signal<CustomerReferenceItem | null>(null);
  private readonly referenceDialogSwap: ModalSwapState = { suspended: false };
  readonly deleteModalOpen = signal(false);
  readonly trustScoreModalOpen = signal(false);
  readonly customDataModalOpen = signal(false);
  readonly pageTitle = $localize`:@@featureAdminProfiles-title:Customer profiles`;
  private readonly capabilities = inject(CONSOLE_CAPABILITIES);
  readonly addProfileAriaLabel = $localize`:@@featureAdminProfiles-add:Add`;
  readonly searchPlaceholder = $localize`:@@featureAdminProfiles-searchPlaceholder:Search profiles`;
  private readonly facade = inject(AdminCustomerProfilesFacade);
  private readonly details = inject(CustomerDetailsFacade);
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly destroyRef = inject(DestroyRef);
  readonly countryOptions = inject(COUNTRIES);
  private readonly countryNames = new Map(this.countryOptions.map(({ code, name }) => [code, name]));
  /** Search + page + size → `GET /admin/billing/customer-profiles?limit&offset&search` (replace-page; URL q / p / n). */
  readonly paging = fpcServerPaging(
    (query) => this.facade.loadProfiles({ search: query.search, page: query.page, pageSize: query.pageSize }),
    { url: '' },
  );
  readonly total = toSignal(this.facade.total$, { initialValue: 0 });
  readonly loading$ = this.facade.loading$;
  readonly creating$ = this.facade.creating$;
  readonly updating$ = this.facade.updating$;
  readonly deleting$ = this.facade.deleting$;
  readonly customDataSaving$ = this.facade.customDataSaving$;
  /** Load errors (page top); write errors are `mutationError` (open dialog). */
  readonly error$ = this.facade.error$;
  readonly mutationError$ = this.facade.mutationError$;
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  private readonly savedVersion = toSignal(this.facade.savedVersion$, { initialValue: null });
  readonly conflict = toSignal(this.facade.conflict$, { initialValue: null });
  readonly profiles = toSignal(this.facade.profiles$, { initialValue: [] as AdminCustomerProfileListItem[] });
  readonly users = toSignal(this.authFacade.users$, { initialValue: [] as UserResponseDto[] });
  readonly trustScoreDetail = toSignal(this.facade.trustScoreDetail$, {
    initialValue: null as ProfileTrustScore | null,
  });
  readonly trustScoreLoading = toSignal(this.facade.trustScoreLoading$, { initialValue: false });
  readonly trustScoreRefreshing = toSignal(this.facade.trustScoreRefreshing$, { initialValue: false });
  readonly customDataSaving = toSignal(this.customDataSaving$, { initialValue: false });
  readonly usersWithoutProfile = computed(() => {
    const profileUserIds = new Set(this.profiles().map((profile) => profile.userId));

    return this.users().filter((user) => !profileUserIds.has(user.id));
  });
  readonly profilePrimaryTitle = customerTitle;
  readonly columns = customerColumns(this.countryNames);
  readonly deleteLabel = DB_DL_DELETE;
  readonly recomputeLabel = $localize`:@@featureAdminProfiles-bulkRecompute:Recompute trust`;
  readonly bulkDeleteTitle = $localize`:@@featureAdminProfiles-bulkDeleteTitle:Delete billing profiles?`;
  readonly selected = signal<readonly string[]>([]);
  readonly confirmBulkDelete = signal(false);
  readonly selectedProfiles = computed(() => {
    const ids = new Set(this.selected());

    return this.profiles().filter((profile) => ids.has(profile.id));
  });
  readonly bulkDeleteMessage = computed(
    () =>
      $localize`:@@featureAdminProfiles-bulkDeleteMessage:${this.selectedProfiles().length}:count: selected billing profiles will be deleted. This action cannot be undone.`,
  );
  readonly rowMenu = customerRowMenu;
  /** Warning on the billing currency card while the currency cannot change. */
  readonly currencyLockedLabel = billingCurrencyLockedLabel();
  editRouting: NotificationRoutingForm = toNotificationRoutingForm(null);
  /** Reference registry of the customer being edited. */
  readonly editReferencesScope = signal<CustomerReferenceScope | null>(null);
  editForm: CustomerProfileForm = emptyCustomerForm();
  /** Billing currency in the edit form (effective currency; changed via its own endpoint, only while nothing is open). */
  editCurrency = DEFAULT_BILLING_CURRENCY;
  editCurrencyInitial = DEFAULT_BILLING_CURRENCY;
  editCurrencyChangeable = true;
  editCurrencyBlockers: CustomerCurrencyBlocker[] = [];
  profileToDelete: AdminCustomerProfileListItem | null = null;
  trustScoreProfile: AdminCustomerProfileListItem | null = null;
  customDataProfile: AdminCustomerProfileListItem | null = null;
  /** `null` while it loads. */
  readonly customData = signal<StoredCustomData | null>(null);
  /** As it was when the edit dialog was opened. */
  readonly editStored = signal<AdminCustomerProfileDetail | null>(null);
  readonly toEditValues = toCustomerValues;
  readonly formatDate = formatBillingDate;
  readonly datevDebtorNumberDisplay = debtorNumberLabel;

  constructor() {
    liveReload(PROFILES_LIVE_AREAS.customers, () => this.facade.refresh());
  }

  readonly readEditValues = (): CustomerValues => customerValues(this.editForm, this.editRouting, this.editCurrency);

  /** Row click / "Open": the detail page of the profile (child route). */
  openDetail(profile: { id: string }): void {
    void this.detailRouter.navigate(['/administration/customer-profiles', profile.id]);
  }

  /** {@link ProfileDetailHost}: the detail page reuses the row actions (and their modals). */
  runProfileAction(action: ProfileHostAction, profile: { id: string }): void {
    this.onRowAction(profile as AdminCustomerProfileListItem, action);
  }

  ngOnInit(): void {
    this.authFacade.loadUsers();
    this.capabilities.load();
    this.registerModalCloseWatchers();
  }

  onRowAction(profile: AdminCustomerProfileListItem, action: string): void {
    this.actionProfileId = profile.id;

    if (action === 'open') {
      this.openDetail(profile);

      return;
    }

    if (action === 'trust') this.openTrustScoreModal(profile);
    else if (action === 'custom-data') this.openCustomDataModal(profile);
    else if (action === 'edit') this.openEditModal(profile);
    else if (action === 'delete') this.openDeleteModal(profile);
    else if (action === 'copy-id') fpcCopyText(profile.id);
  }

  async recomputeTrustSelected(): Promise<void> {
    await this.runBulk(({ id }) => this.details.recomputeTrustScore(id));
  }

  async deleteSelected(): Promise<void> {
    await this.runBulk(({ id }) => this.details.delete(id));
  }

  openCreateModal(): void {
    this.facade.clearMutationError();
    showModal(this.createModalOpen);
  }

  /** Plus in the registry: the profile modal steps aside for the create dialog and comes back when it closes. */
  openReferenceCreate(): void {
    swapToOverlayModal({
      underlyingOpen: this.editModalOpen,
      overlayOpen: this.referenceCreateOpen,
      swapState: this.referenceDialogSwap,
    });
  }

  /** A registry row: same swap for the details dialog (documents, invoice recipient). */
  openReferenceDetails(item: CustomerReferenceItem): void {
    this.referenceDetailsItem.set(item);
    swapToOverlayModal({
      underlyingOpen: this.editModalOpen,
      overlayOpen: this.referenceDetailsOpen,
      swapState: this.referenceDialogSwap,
    });
  }

  onReferenceDialogClosed(): void {
    restoreUnderlyingModal({ underlyingOpen: this.editModalOpen, swapState: this.referenceDialogSwap });
  }

  openEditModal(profile: AdminCustomerProfileListItem): void {
    this.facade.clearMutationError();
    this.details.getById(profile.id).subscribe({
      next: (full) => {
        this.fillEdit(full);
        showModal(this.editModalOpen);
      },
    });
  }

  openDeleteModal(profile: AdminCustomerProfileListItem): void {
    this.facade.clearMutationError();
    this.profileToDelete = profile;
    showModal(this.deleteModalOpen);
  }

  openTrustScoreModal(profile: AdminCustomerProfileListItem): void {
    this.facade.clearMutationError();
    this.trustScoreProfile = profile;
    this.facade.loadTrustScore(profile.id);
    showModal(this.trustScoreModalOpen);
  }

  openCustomDataModal(profile: AdminCustomerProfileListItem): void {
    this.facade.clearMutationError();
    this.customDataProfile = profile;
    this.customData.set(null);
    showModal(this.customDataModalOpen);
    this.details.getById(profile.id).subscribe({
      next: (full) => this.customData.set(full),
      error: () => this.customData.set({ customData: {}, customDataVersion: '' }),
    });
  }

  create(profile: CreateAdminCustomerProfileDto): void {
    this.facade.createProfile(profile);
  }

  submitEdit(): void {
    const stored = this.editStored();

    if (!stored || !isEinvoiceEndpointValid(this.editForm.einvoiceEndpoint)) return;

    // The billing currency is only sent when it was changed (and may change: nothing open).
    const currencyChanged = this.editCurrencyChangeable && this.editCurrency !== this.editCurrencyInitial;
    const profile = toCustomerRequest(this.editForm, this.editRouting);
    const version = this.savedVersion() ?? stored.version;

    this.facade.updateProfile(stored.id, profile, version, ...(currencyChanged ? [this.editCurrency] : []));
  }

  /** Goes on with what is saved now, and with my changes if the person wants them. */
  continueEdit({ routing, billingCurrency, ...fields }: CustomerValues): void {
    const current = this.conflict();

    if (!current) return;

    this.fillEdit(current);
    Object.assign(this.editForm, fields);
    this.editRouting = routing;
    this.editCurrency = billingCurrency;
    this.closeConflict();
  }

  saveCustomData(change: CustomDataChange): void {
    if (this.customDataProfile) this.facade.saveCustomData(this.customDataProfile.id, change);
  }

  /** Back to the form, with everything as it was typed. */
  closeConflict(): void {
    this.facade.clearMutationError();
  }

  confirmDelete(): void {
    if (!this.profileToDelete) return;

    this.facade.deleteProfile(this.profileToDelete.id);
  }

  recomputeTrustScore(): void {
    if (!this.trustScoreProfile) return;

    this.facade.recomputeTrustScore(this.trustScoreProfile.id);
  }

  private announce(type: ProfileMutationEvent['type']): void {
    if (this.actionProfileId) this.profileMutations.next({ type, id: this.actionProfileId });
  }

  /** One request per selected profile, so that the result can name those that failed. */
  private async runBulk(send: (profile: AdminCustomerProfileListItem) => Observable<unknown>): Promise<void> {
    const profiles = this.selectedProfiles();

    if (profiles.length === 0) return;

    const result = await fpcRunBulk(profiles, (profile) => firstValueFrom(send(profile)));

    this.notify.result(dbBulkSummary(result, customerTitle));
    this.selected.set([]);
    this.paging.reload();
  }

  private fillEdit(full: AdminCustomerProfileDetail): void {
    this.editStored.set(full);
    this.editForm = toCustomerForm(full);
    this.editRouting = toNotificationRoutingForm(full.notificationRouting);
    this.editReferencesScope.set({ kind: 'admin', userId: full.userId });
    this.editCurrency = full.effectiveCurrency || DEFAULT_BILLING_CURRENCY;
    this.editCurrencyInitial = this.editCurrency;
    this.editCurrencyChangeable = full.currencyChangeable !== false;
    this.editCurrencyBlockers = full.currencyBlockers ?? [];
  }

  private resetEditForm(): void {
    this.editForm = emptyCustomerForm();
    this.editRouting = toNotificationRoutingForm(null);
  }

  private registerModalCloseWatchers(): void {
    // The current page again (replace-page), so search / page / size stay.
    const reloadProfiles = (): void => this.paging.reload();
    const closeAfter = (
      loading$: Observable<boolean>,
      error$: Observable<string | null>,
      open: WritableSignal<boolean>,
      message: string,
      next: () => void,
    ): void =>
      watchMutationModalClose({
        loading$,
        error$,
        open,
        destroyRef: this.destroyRef,
        onSuccess: () => {
          this.notify.success(message);
          next();
        },
      });

    closeAfter(
      this.creating$,
      this.mutationError$,
      this.createModalOpen,
      $localize`:@@featureAdminProfiles-toastCreated:Billing profile created.`,
      reloadProfiles,
    );
    closeAfter(
      this.updating$,
      this.facade.refusal$,
      this.editModalOpen,
      $localize`:@@featureAdminProfiles-toastUpdated:Billing profile saved.`,
      () => {
        this.announce('updated');
        this.resetEditForm();
        reloadProfiles();
      },
    );
    closeAfter(
      this.deleting$,
      this.mutationError$,
      this.deleteModalOpen,
      $localize`:@@featureAdminProfiles-toastDeleted:Billing profile deleted.`,
      () => {
        this.announce('deleted');
        this.profileToDelete = null;
        reloadProfiles();
      },
    );
    closeAfter(
      this.customDataSaving$,
      this.facade.refusal$,
      this.customDataModalOpen,
      $localize`:@@featureAdminProfiles-toastCustomDataSaved:Custom data saved.`,
      () => {
        this.announce('custom-data');
        this.customDataProfile = null;
      },
    );
  }
}
