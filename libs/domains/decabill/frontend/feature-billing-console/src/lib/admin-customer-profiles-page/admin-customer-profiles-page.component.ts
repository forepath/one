import { CommonModule, DatePipe } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
  ViewChild,
  ChangeDetectionStrategy,
  forwardRef,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterOutlet } from '@angular/router';
import {
  AdminCustomerProfilesFacade,
  AdminCustomerProfilesService,
  BillingCapabilitiesFacade,
  type AdminCustomerProfileListItem,
  type CustomerCurrencyBlocker,
  type CustomerTrustLevel,
  type CustomerTrustScoreDetail,
  type CustomerTrustScoreFactor,
  type CustomerProfileDto,
  type CustomerReferenceScope,
  type VatIdValidationStatus,
  fromNotificationRoutingForm,
  type NotificationRoutingForm,
  toNotificationRoutingForm,
  type CustomerReferenceItem,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { AuthenticationFacade, type UserResponseDto } from '@forepath/identity/frontend';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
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
  FpcSpinnerComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcItemCardComponent,
  FpcInputGroupComponent,
  FpcCollapsibleCardComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
} from '@forepath/shared/frontend/ui-components';
import { firstValueFrom, Subject } from 'rxjs';

import { BillingAdminUserSelectComponent } from '../billing-admin-user-select/billing-admin-user-select.component';
import { BILLING_COUNTRY_OPTIONS, DEFAULT_BILLING_COUNTRY_CODE, withOptionalCountry } from '../billing-country-options';
import { DEFAULT_BILLING_CURRENCY, formatBillingDate } from '../billing-format';
import {
  showBillingModal,
  watchBillingMutationModalClose,
  type BillingModalSwapState,
  restoreUnderlyingBillingModal,
  swapToOverlayBillingModal,
} from '../billing-modal';
import {
  getCustomerTrustLevelIconClass,
  getCustomerTrustLevelLabel,
  getCustomerTrustLevelTextClass,
  getCountryDisplayName,
  getProfileCompleteLabel,
  getProfileCompleteTextClass,
  getUnavailableLabel,
  getVatIdValidationStatusIconClass,
  getVatIdValidationStatusLabel,
} from '../billing-status-labels';
import { CustomerReferenceDialogsComponent } from '../customer-references/customer-reference-dialogs/customer-reference-dialogs.component';
import { CustomerReferencesRegistryComponent } from '../customer-references/customer-references-registry/customer-references-registry.component';
import { StandingReferenceFieldsComponent } from '../customer-references/standing-reference-fields/standing-reference-fields.component';
import { DeliveryPreferenceFieldComponent } from '../document-delivery/delivery-preference-field/delivery-preference-field.component';
import {
  consoleOutputLanguage,
  OutputLanguageFieldComponent,
} from '../document-delivery/output-language-field/output-language-field.component';
import { LinkedDocumentsComponent } from '../documents/linked-documents/linked-documents.component';
import { EinvoiceSettingsFieldsComponent } from '../einvoice/einvoice-settings-fields/einvoice-settings-fields.component';
import { einvoiceSettingsPayload, isEinvoiceEndpointValid } from '../einvoice/einvoice-settings.util';
import { NotificationRoutingFieldsComponent } from '../notification-routing/notification-routing-fields/notification-routing-fields.component';
import {
  PROFILE_DETAIL_HOST,
  type ProfileDetailHost,
  type ProfileHostAction,
  type ProfileMutationEvent,
} from '../profile-detail/profile-detail-host';
import {
  BillingCurrencyFieldComponent,
  billingCurrencyLockedLabel,
} from '../shared/billing-currency-field/billing-currency-field.component';
import {
  DB_DL_DELETE,
  dbBulkSummary,
  dbCopyIdItem,
  type DbBulkResult,
  DB_DL_TRUST_SCORE,
  DB_DL_CUSTOM_DATA,
  DB_DL_EDIT,
  dbOpenItem,
} from '../shared/data-list';
import { dbServerPaging } from '../shared/server-paging';
import { trustState } from '../shared/table-states';

@Component({
  selector: 'framework-admin-customer-profiles-page',
  standalone: true,
  imports: [
    RouterOutlet,
    LinkedDocumentsComponent,
    OutputLanguageFieldComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
    FpcInputGroupComponent,
    CustomerReferencesRegistryComponent,
    CustomerReferenceDialogsComponent,
    StandingReferenceFieldsComponent,
    NotificationRoutingFieldsComponent,
    FpcCollapsibleCardComponent,
    FpcItemCardComponent,
    DeliveryPreferenceFieldComponent,
    BillingCurrencyFieldComponent,
    CommonModule,
    FormsModule,
    BillingAdminUserSelectComponent,
    EinvoiceSettingsFieldsComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcConfirmDialogComponent,
    FpcEmptyStateComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcSpinnerComponent,
    FpcTableCellDirective,
  ],
  providers: [
    { provide: PROFILE_DETAIL_HOST, useExisting: forwardRef(() => AdminCustomerProfilesPageComponent) },
    DatePipe,
  ],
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

  @ViewChild('createUserSelect') private createUserSelect?: BillingAdminUserSelectComponent;

  readonly createModalOpen = signal(false);
  readonly editModalOpen = signal(false);
  /** Reference registry card: open state kept across the dialog swap (the profile modal re-renders its content). */
  readonly referenceRegistryOpen = signal(false);
  readonly referenceRegistryReload = signal(0);
  readonly referenceCreateOpen = signal(false);
  readonly referenceDetailsOpen = signal(false);
  readonly referenceDetailsItem = signal<CustomerReferenceItem | null>(null);
  private readonly referenceDialogSwap: BillingModalSwapState = { suspended: false };

  readonly deleteModalOpen = signal(false);
  readonly trustScoreModalOpen = signal(false);
  readonly customDataModalOpen = signal(false);

  readonly pageTitle = $localize`:@@featureAdminProfiles-title:Customer profiles`;
  private readonly capabilitiesFacade = inject(BillingCapabilitiesFacade);
  /** Selectable e-invoice formats and the issuer default (capabilities). */
  readonly einvoiceFormats = toSignal(this.capabilitiesFacade.einvoiceFormats$, { initialValue: [] });
  /** Letters can be chosen as preferred delivery (postal provider configured). */
  readonly postalAvailable = toSignal(this.capabilitiesFacade.postalDeliveryAvailable$, { initialValue: false });
  readonly einvoiceDefaultFormat = toSignal(this.capabilitiesFacade.einvoiceDefaultFormat$, { initialValue: null });
  readonly addProfileAriaLabel = $localize`:@@featureAdminProfiles-add:Add`;
  readonly searchPlaceholder = $localize`:@@featureAdminProfiles-searchPlaceholder:Search profiles`;

  private readonly facade = inject(AdminCustomerProfilesFacade);
  private readonly profilesService = inject(AdminCustomerProfilesService);
  private readonly authFacade = inject(AuthenticationFacade);
  private readonly destroyRef = inject(DestroyRef);
  private readonly datePipe = inject(DatePipe);

  readonly countryOptions = BILLING_COUNTRY_OPTIONS;
  /** Search + page + size → `GET /admin/billing/customer-profiles?limit&offset&search` (replace-page; URL q / p / n). */
  readonly paging = dbServerPaging(
    (query) => this.facade.loadProfiles({ search: query.search, page: query.page, pageSize: query.pageSize }),
    { url: '' },
  );
  readonly total = toSignal(this.facade.total$, { initialValue: 0 });
  readonly profiles$ = this.facade.profiles$;

  readonly loading$ = this.facade.loading$;
  readonly creating$ = this.facade.creating$;
  readonly updating$ = this.facade.updating$;
  readonly deleting$ = this.facade.deleting$;
  readonly customDataSaving$ = this.facade.customDataSaving$;
  /** Load errors (page top); write errors are `mutationError` (open dialog). */
  readonly error$ = this.facade.error$;
  readonly mutationError$ = this.facade.mutationError$;
  readonly mutationError = toSignal(this.facade.mutationError$, { initialValue: null as string | null });
  readonly trustScoreDetail$ = this.facade.trustScoreDetail$;
  readonly trustScoreLoading$ = this.facade.trustScoreLoading$;
  readonly trustScoreRefreshing$ = this.facade.trustScoreRefreshing$;

  readonly profiles = toSignal(this.facade.profiles$, { initialValue: [] as AdminCustomerProfileListItem[] });
  readonly users = toSignal(this.authFacade.users$, { initialValue: [] as UserResponseDto[] });
  readonly trustScoreDetail = toSignal(this.trustScoreDetail$, {
    initialValue: null as CustomerTrustScoreDetail | null,
  });
  readonly trustScoreLoading = toSignal(this.trustScoreLoading$, { initialValue: false });
  readonly trustScoreRefreshing = toSignal(this.trustScoreRefreshing$, { initialValue: false });
  readonly customDataSaving = toSignal(this.customDataSaving$, { initialValue: false });

  readonly usersWithoutProfile = computed(() => {
    const profileUserIds = new Set(this.profiles().map((profile) => profile.userId));

    return this.users().filter((user) => !profileUserIds.has(user.id));
  });

  readonly columns: FpcTableColumn<AdminCustomerProfileListItem>[] = [
    {
      id: 'trust',
      label: $localize`:@@featureAdminProfiles-colTrust:Trust`,
      type: 'state',
      state: (profile) => trustState(profile.trustLevel),
    },
    {
      id: 'name',
      label: $localize`:@@featureAdminProfiles-colCustomer:Customer`,
      value: (profile) => this.profilePrimaryTitle(profile),
      required: true,
      priority: 1,
    },
    {
      id: 'customerNumber',
      label: $localize`:@@featureAdminProfiles-colCustomerNumber:Customer no.`,
      value: (profile) => profile.customerNumber ?? '',
      mono: true,
      priority: 1,
    },
    {
      id: 'complete',
      label: $localize`:@@featureAdminProfiles-colProfile:Profile`,
      value: (profile) => this.profileCompleteLabel(profile.isComplete),
      priority: 2,
    },
    {
      id: 'user',
      label: $localize`:@@featureAdminProfiles-colUser:User`,
      value: (profile) => this.profileUserLabel(profile),
      priority: 2,
    },
    {
      id: 'contact',
      label: $localize`:@@featureAdminProfiles-colContact:Contact`,
      value: (profile) => this.profileSecondaryName(profile) ?? '',
      priority: 3,
      // DB-02: secondary columns off by default (column chooser) so the list fits 1440 px with ⋮ visible.
      hidden: true,
    },
    {
      id: 'country',
      label: $localize`:@@featureAdminProfiles-colCountry:Country`,
      value: (profile) => this.profileCountryLabel(profile.country),
      priority: 3,
    },
    {
      id: 'currency',
      label: $localize`:@@featureAdminProfiles-colCurrency:Currency`,
      value: (profile) => profile.effectiveCurrency ?? '',
      mono: true,
      priority: 3,
      hidden: true,
    },
    {
      id: 'updated',
      label: $localize`:@@featureAdminProfiles-colUpdated:Updated`,
      value: (profile) => profile.updatedAt,
      priority: 3,
      hidden: true,
    },
  ];

  readonly trustFactorsLabel = $localize`:@@featureAdminProfiles-trustFactors:Trust factors`;
  readonly trustFactorColumns: FpcTableColumn<CustomerTrustScoreFactor>[] = [
    {
      id: 'name',
      label: $localize`:@@featureAdminProfiles-colFactor:Factor`,
      value: (factor) => factor.label,
      required: true,
      priority: 1,
    },
    {
      id: 'description',
      label: $localize`:@@featureAdminProfiles-colDescription:Description`,
      value: (factor) => factor.description,
      priority: 2,
    },
    {
      id: 'points',
      label: $localize`:@@featureAdminProfiles-colPoints:Points`,
      value: (factor) => factor.points,
      align: 'end',
      priority: 1,
    },
  ];

  readonly deleteLabel = DB_DL_DELETE;
  /** Accessible names of the custom-data row inputs (no visible label): "Key 1", "Value <key>". */
  readonly customDataKeyLabel = $localize`:@@featureAdminProfiles-customDataKeyPlaceholder:Key`;
  readonly customDataAddLabel = $localize`:@@featureAdminProfiles-customDataAdd:Add line`;
  readonly customDataEmptyText = $localize`:@@featureAdminProfiles-customDataNone:No custom data yet.`;
  private readonly customDataEntryWord = $localize`:@@featureAdminProfiles-customDataItem:Entry`;
  readonly customDataItemLabel = (row: { key: string }, index: number): string =>
    row.key.trim() || `${this.customDataEntryWord} ${index + 1}`;
  readonly customDataValueLabel = $localize`:@@featureAdminProfiles-customDataValuePlaceholder:Value`;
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
  readonly rowMenu = (): FpcMenuItem[] => [
    dbOpenItem(),
    { id: 'trust', label: DB_DL_TRUST_SCORE, icon: 'shield-check' },
    { id: 'custom-data', label: DB_DL_CUSTOM_DATA, icon: 'database' },
    { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
    { id: 'delete', label: this.deleteLabel, icon: 'trash', danger: true, dividerBefore: true },
    dbCopyIdItem(),
  ];

  createForm: CustomerProfileDto & { userId: string } = this.emptyCreateForm();
  /** Custom notification routing of the create / edit forms (shared `profileFields` template, keyed by prefix). */
  /** Warning on the billing currency card while the currency cannot change. */
  readonly currencyLockedLabel = billingCurrencyLockedLabel();
  createRouting: NotificationRoutingForm = toNotificationRoutingForm(null);
  editRouting: NotificationRoutingForm = toNotificationRoutingForm(null);
  /** Reference registry of the customer being edited. */
  readonly editReferencesScope = signal<CustomerReferenceScope | null>(null);
  editForm: CustomerProfileDto & {
    id: string;
    customerNumber?: string;
    datevDebtorNumber?: number | null;
    vatIdValidationStatus?: VatIdValidationStatus;
    vatIdValidatedAt?: string | null;
  } = this.emptyEditForm();
  /** Billing currency in the edit form (effective currency; changed via its own endpoint, only while nothing is open). */
  editCurrency = DEFAULT_BILLING_CURRENCY;
  editCurrencyInitial = DEFAULT_BILLING_CURRENCY;
  editCurrencyChangeable = true;
  editCurrencyBlockers: CustomerCurrencyBlocker[] = [];
  profileToDelete: AdminCustomerProfileListItem | null = null;
  trustScoreProfile: AdminCustomerProfileListItem | null = null;
  customDataProfile: AdminCustomerProfileListItem | null = null;
  customDataProfileId = '';
  customDataOriginal: Record<string, string> = {};
  customDataRows: Array<{ key: string; value: string; existingKey: boolean }> = [];
  customDataLoading = signal(false);

  /** Row click / "Open": the detail page of the profile (child route). */
  openDetail(profile: { id: string }): void {
    void this.detailRouter.navigate(['/administration/customer-profiles', profile.id]);
  }

  /** {@link ProfileDetailHost}: the detail page reuses the row actions (and their modals). */
  runProfileAction(action: ProfileHostAction, profile: { id: string }): void {
    this.onRowAction(profile as AdminCustomerProfileListItem, action);
  }

  private announce(type: ProfileMutationEvent['type']): void {
    if (this.actionProfileId) this.profileMutations.next({ type, id: this.actionProfileId });
  }

  ngOnInit(): void {
    this.authFacade.loadUsers();
    this.capabilitiesFacade.loadCapabilities();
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

  /** Bulk Recompute trust: one `POST /admin/billing/customer-profiles/:id/trust-score/recompute` per profile. */
  async recomputeTrustSelected(): Promise<void> {
    const profiles = this.selectedProfiles();

    if (profiles.length === 0) return;

    const result = await fpcRunBulk(profiles, (profile) =>
      firstValueFrom(this.profilesService.recomputeTrustScore(profile.id)),
    );

    this.finishBulk(dbBulkSummary(result, (profile) => this.profilePrimaryTitle(profile)));
  }

  /** Bulk Delete: one `DELETE /admin/billing/customer-profiles/:id` per profile. */
  async deleteSelected(): Promise<void> {
    const profiles = this.selectedProfiles();

    if (profiles.length === 0) return;

    const result = await fpcRunBulk(profiles, (profile) => firstValueFrom(this.profilesService.delete(profile.id)));

    this.finishBulk(dbBulkSummary(result, (profile) => this.profilePrimaryTitle(profile)));
  }

  private finishBulk(result: DbBulkResult): void {
    this.notify.result(result);
    this.selected.set([]);
    this.paging.reload();
  }

  profileUpdatedAt(profile: AdminCustomerProfileListItem): string {
    return profile.updatedAt;
  }

  factorPoints(factor: CustomerTrustScoreFactor): number {
    return factor.points;
  }

  formatPoints(points: number): string {
    return `${points > 0 ? '+' : ''}${points}`;
  }

  openCreateModal(): void {
    this.facade.clearMutationError();
    this.resetCreateForm();
    showBillingModal(this.createModalOpen);
    queueMicrotask(() => this.createUserSelect?.reset());
  }

  /** Plus in the registry: the profile modal steps aside for the create dialog and comes back when it closes. */
  openReferenceCreate(): void {
    swapToOverlayBillingModal({
      underlyingOpen: this.editModalOpen,
      overlayOpen: this.referenceCreateOpen,
      swapState: this.referenceDialogSwap,
    });
  }

  /** A registry row: same swap for the details dialog (documents, invoice recipient). */
  openReferenceDetails(item: CustomerReferenceItem): void {
    this.referenceDetailsItem.set(item);
    swapToOverlayBillingModal({
      underlyingOpen: this.editModalOpen,
      overlayOpen: this.referenceDetailsOpen,
      swapState: this.referenceDialogSwap,
    });
  }

  onReferenceDialogClosed(): void {
    restoreUnderlyingBillingModal({ underlyingOpen: this.editModalOpen, swapState: this.referenceDialogSwap });
  }

  openEditModal(profile: AdminCustomerProfileListItem): void {
    this.facade.clearMutationError();
    this.profilesService.getById(profile.id).subscribe({
      next: (full) => {
        this.editForm = {
          id: full.id,
          customerNumber: full.customerNumber,
          datevDebtorNumber: full.datevDebtorNumber ?? null,
          firstName: full.firstName ?? '',
          lastName: full.lastName ?? '',
          company: full.company ?? '',
          customerType: full.customerType ?? 'consumer',
          vatId: full.vatId ?? '',
          vatIdValidationStatus: full.vatIdValidationStatus ?? 'none',
          vatIdValidatedAt: full.vatIdValidatedAt ?? null,
          email: full.email ?? '',
          addressLine1: full.addressLine1 ?? '',
          addressLine2: full.addressLine2 ?? '',
          postalCode: full.postalCode ?? '',
          city: full.city ?? '',
          state: full.state ?? '',
          country: full.country ?? DEFAULT_BILLING_COUNTRY_CODE,
          phone: full.phone ?? '',
          einvoiceFormat: full.einvoiceFormat ?? null,
          buyerReference: full.buyerReference ?? '',
          einvoiceEndpoint: full.einvoiceEndpoint ?? '',
          standingOrderReference: full.standingOrderReference ?? '',
          orderReferenceRequired: full.orderReferenceRequired ?? false,
          preferredDeliveryChannel: full.preferredDeliveryChannel ?? 'email',
          language: full.language ?? null,
        };
        this.editRouting = toNotificationRoutingForm(full.notificationRouting);
        this.editReferencesScope.set({ kind: 'admin', userId: full.userId });
        this.editCurrency = full.effectiveCurrency || DEFAULT_BILLING_CURRENCY;
        this.editCurrencyInitial = this.editCurrency;
        this.editCurrencyChangeable = full.currencyChangeable !== false;
        this.editCurrencyBlockers = full.currencyBlockers ?? [];
        showBillingModal(this.editModalOpen);
      },
    });
  }

  openDeleteModal(profile: AdminCustomerProfileListItem): void {
    this.facade.clearMutationError();
    this.profileToDelete = profile;
    showBillingModal(this.deleteModalOpen);
  }

  openTrustScoreModal(profile: AdminCustomerProfileListItem): void {
    this.facade.clearMutationError();
    this.trustScoreProfile = profile;
    this.facade.loadTrustScore(profile.id);
    showBillingModal(this.trustScoreModalOpen);
  }

  openCustomDataModal(profile: AdminCustomerProfileListItem): void {
    this.facade.clearMutationError();
    this.customDataProfile = profile;
    this.customDataProfileId = profile.id;
    this.customDataOriginal = {};
    this.customDataRows = [];
    this.customDataLoading.set(true);
    showBillingModal(this.customDataModalOpen);
    this.profilesService.getById(profile.id).subscribe({
      next: (full) => {
        const customData = full.customData ?? {};

        this.customDataOriginal = { ...customData };
        this.customDataRows = Object.entries(customData).map(([key, value]) => ({
          key,
          value,
          existingKey: true,
        }));
        this.customDataLoading.set(false);
      },
      error: () => {
        this.customDataLoading.set(false);
      },
    });
  }

  addCustomDataRow(): void {
    this.customDataRows = [...this.customDataRows, { key: '', value: '', existingKey: false }];
  }

  removeCustomDataRow(index: number): void {
    const list = [...this.customDataRows];

    list.splice(index, 1);
    this.customDataRows = list;
  }

  /** The e-invoice address is empty or valid (an invalid one blocks saving, so its card opens). */
  einvoiceEndpointValid(endpoint: string | null | undefined): boolean {
    return isEinvoiceEndpointValid(endpoint);
  }

  submitCreate(): void {
    if (!this.createForm.userId) return;

    if (!isEinvoiceEndpointValid(this.createForm.einvoiceEndpoint)) return;

    const { userId, ...dto } = this.createForm;

    this.facade.createProfile(
      withOptionalCountry({
        userId,
        ...dto,
        ...einvoiceSettingsPayload(dto),
        ...standingReferencePayload(dto),
        notificationRouting: fromNotificationRoutingForm(this.createRouting),
      }),
    );
  }

  submitEdit(): void {
    if (!this.editForm.id) return;

    const {
      id,
      customerNumber: _customerNumber,
      datevDebtorNumber: _datevDebtorNumber,
      vatIdValidationStatus: _status,
      vatIdValidatedAt: _validatedAt,
      ...dto
    } = this.editForm;

    if (!isEinvoiceEndpointValid(dto.einvoiceEndpoint)) return;

    // The billing currency is only sent when it was changed (and may change: nothing open).
    const currencyChanged = this.editCurrencyChangeable && this.editCurrency !== this.editCurrencyInitial;
    const profile = withOptionalCountry({
      ...dto,
      ...einvoiceSettingsPayload(dto),
      ...standingReferencePayload(dto),
      notificationRouting: fromNotificationRoutingForm(this.editRouting),
    });

    if (currencyChanged) {
      this.facade.updateProfile(id, profile, this.editCurrency);
    } else {
      this.facade.updateProfile(id, profile);
    }
  }

  submitCustomData(): void {
    if (!this.customDataProfileId || this.customDataLoading() || this.customDataSaving()) return;

    const next: Record<string, string> = {};
    const seenKeys = new Set<string>();

    for (const row of this.customDataRows) {
      const key = row.key.trim();

      if (!key) continue;

      if (seenKeys.has(key)) return;

      seenKeys.add(key);
      next[key] = row.value;
    }

    this.facade.saveCustomData(this.customDataProfileId, this.customDataOriginal, next);
  }

  confirmDelete(): void {
    if (!this.profileToDelete) return;

    this.facade.deleteProfile(this.profileToDelete.id);
  }

  recomputeTrustScore(): void {
    if (!this.trustScoreProfile) return;

    this.facade.recomputeTrustScore(this.trustScoreProfile.id);
  }

  formatDate(value?: string): string {
    if (!value) return '-';

    return formatBillingDate(value, '-');
  }

  datevDebtorNumberDisplay(value: number | null | undefined): string {
    if (value == null) {
      return $localize`:@@featureAdminProfiles-datevDebtorNotAssigned:Not assigned yet`;
    }

    return String(value);
  }

  profilePrimaryTitle(profile: AdminCustomerProfileListItem): string {
    const company = profile.company?.trim();

    if (company) {
      return company;
    }

    return (
      this.profilePersonName(profile) || profile.email?.trim() || profile.userEmail?.trim() || getUnavailableLabel()
    );
  }

  profileSecondaryName(profile: AdminCustomerProfileListItem): string | null {
    if (!profile.company?.trim()) {
      return null;
    }

    return this.profilePersonName(profile) || null;
  }

  profileUserLabel(profile: AdminCustomerProfileListItem): string {
    return profile.userEmail?.trim() || getUnavailableLabel();
  }

  profileCountryLabel(country: string | null | undefined): string {
    return getCountryDisplayName(country);
  }

  profileCompleteLabel(isComplete: boolean): string {
    return getProfileCompleteLabel(isComplete);
  }

  profileCompleteTextClass(isComplete: boolean): string {
    return getProfileCompleteTextClass(isComplete);
  }

  vatIdValidationStatusLabel(status: string | null | undefined): string {
    return getVatIdValidationStatusLabel(status);
  }

  vatIdValidationStatusIconClass(status: string | null | undefined): string {
    return getVatIdValidationStatusIconClass(status);
  }

  profileTrustLabel(level: CustomerTrustLevel | null | undefined): string {
    return getCustomerTrustLevelLabel(level);
  }

  profileTrustTextClass(level: CustomerTrustLevel | null | undefined): string {
    return getCustomerTrustLevelTextClass(level);
  }

  profileTrustIconClass(level: CustomerTrustLevel | null | undefined): string {
    return getCustomerTrustLevelIconClass(level);
  }

  isTrustLightActive(level: CustomerTrustLevel | null | undefined, color: CustomerTrustLevel): boolean {
    return level === color;
  }

  trustScorePointsClass(points: number): string {
    if (points > 0) return 'text-success';

    if (points < 0) return 'text-danger';

    return 'text-secondary';
  }

  private profilePersonName(profile: AdminCustomerProfileListItem): string {
    return [profile.firstName, profile.lastName].filter(Boolean).join(' ').trim();
  }

  private emptyCreateForm(): CustomerProfileDto & { userId: string } {
    return {
      userId: '',
      firstName: '',
      lastName: '',
      company: '',
      customerType: 'consumer',
      vatId: '',
      email: '',
      addressLine1: '',
      addressLine2: '',
      postalCode: '',
      city: '',
      state: '',
      country: DEFAULT_BILLING_COUNTRY_CODE,
      phone: '',
      einvoiceFormat: null,
      buyerReference: '',
      einvoiceEndpoint: '',
      preferredDeliveryChannel: 'email',
      language: consoleOutputLanguage(),
    };
  }

  private emptyEditForm(): CustomerProfileDto & {
    id: string;
    customerNumber?: string;
    datevDebtorNumber?: number | null;
    vatIdValidationStatus?: VatIdValidationStatus;
    vatIdValidatedAt?: string | null;
  } {
    return {
      id: '',
      customerNumber: '',
      datevDebtorNumber: null,
      firstName: '',
      lastName: '',
      company: '',
      customerType: 'consumer',
      vatId: '',
      vatIdValidationStatus: 'none',
      vatIdValidatedAt: null,
      email: '',
      addressLine1: '',
      addressLine2: '',
      postalCode: '',
      city: '',
      state: '',
      country: DEFAULT_BILLING_COUNTRY_CODE,
      phone: '',
      einvoiceFormat: null,
      buyerReference: '',
      einvoiceEndpoint: '',
      preferredDeliveryChannel: 'email',
      language: null,
    };
  }

  private resetCreateForm(): void {
    this.createForm = this.emptyCreateForm();
    this.createRouting = toNotificationRoutingForm(null);
  }

  routingFor(prefix: string): NotificationRoutingForm {
    return prefix === 'edit' ? this.editRouting : this.createRouting;
  }

  setRouting(prefix: string, routing: NotificationRoutingForm): void {
    if (prefix === 'edit') {
      this.editRouting = routing;
    } else {
      this.createRouting = routing;
    }
  }

  private resetEditForm(): void {
    this.editForm = this.emptyEditForm();
    this.editRouting = toNotificationRoutingForm(null);
  }

  private resetCustomDataForm(): void {
    this.customDataProfile = null;
    this.customDataProfileId = '';
    this.customDataOriginal = {};
    this.customDataRows = [];
    this.customDataLoading.set(false);
  }

  private registerModalCloseWatchers(): void {
    // The current page again (replace-page), so search / page / size stay.
    const reloadProfiles = (): void => this.paging.reload();

    watchBillingMutationModalClose({
      loading$: this.creating$,
      error$: this.mutationError$,
      open: this.createModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.notify.success($localize`:@@featureAdminProfiles-toastCreated:Billing profile created.`);
        this.resetCreateForm();
        reloadProfiles();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.updating$,
      error$: this.mutationError$,
      open: this.editModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.notify.success($localize`:@@featureAdminProfiles-toastUpdated:Billing profile saved.`);
        this.announce('updated');
        this.resetEditForm();
        reloadProfiles();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.deleting$,
      error$: this.mutationError$,
      open: this.deleteModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.notify.success($localize`:@@featureAdminProfiles-toastDeleted:Billing profile deleted.`);
        this.announce('deleted');
        this.profileToDelete = null;
        reloadProfiles();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.customDataSaving$,
      error$: this.mutationError$,
      open: this.customDataModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.notify.success($localize`:@@featureAdminProfiles-toastCustomDataSaved:Custom data saved.`);
        this.announce('custom-data');
        this.resetCustomDataForm();
      },
    });
  }
}

/** Standing order reference trimmed (blank: none) and the "reference required" flag as a boolean. */
function standingReferencePayload(form: CustomerProfileDto): CustomerProfileDto {
  return {
    standingOrderReference: form.standingOrderReference?.trim() || null,
    orderReferenceRequired: form.orderReferenceRequired === true,
  };
}
