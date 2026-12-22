import { CommonModule, DatePipe } from '@angular/common';
import {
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
import { FormsModule } from '@angular/forms';
import { Router, RouterOutlet } from '@angular/router';
import {
  AdminSupplierProfilesFacade,
  AdminSupplierProfilesService,
  BillingCapabilitiesFacade,
  type AdminSupplierProfileListItem,
  type SupplierProfileDto,
  type VatIdValidationStatus,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcItemCardComponent,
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
  FpcInputGroupComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
  FpcCollapsibleCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { firstValueFrom, Subject } from 'rxjs';

import { BILLING_COUNTRY_OPTIONS, DEFAULT_BILLING_COUNTRY_CODE, withOptionalCountry } from '../billing-country-options';
import { formatBillingDate } from '../billing-format';
import { showBillingModal, watchBillingMutationModalClose } from '../billing-modal';
import {
  getCountryDisplayName,
  getCustomerTrustLevelLabel,
  getProfileCompleteLabel,
  getProfileCompleteTextClass,
  getUnavailableLabel,
  getVatIdValidationStatusIconClass,
  getVatIdValidationStatusLabel,
} from '../billing-status-labels';
import { LinkedDocumentsComponent } from '../documents/linked-documents/linked-documents.component';
import {
  PROFILE_DETAIL_HOST,
  type ProfileDetailHost,
  type ProfileHostAction,
  type ProfileMutationEvent,
} from '../profile-detail/profile-detail-host';
import {
  DB_DL_DELETE,
  dbBulkSummary,
  dbCopyIdItem,
  DB_DL_CUSTOM_DATA,
  DB_DL_EDIT,
  dbOpenItem,
} from '../shared/data-list';
import { dbServerPaging } from '../shared/server-paging';
import { profileCompleteState } from '../shared/table-states';

@Component({
  selector: 'framework-admin-supplier-profiles-page',
  standalone: true,
  imports: [
    RouterOutlet,
    FpcCollapsibleCardComponent,
    LinkedDocumentsComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
    FpcInputGroupComponent,
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcItemCardComponent,
    FpcConfirmDialogComponent,
    FpcEmptyStateComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcSpinnerComponent,
    FpcTableCellDirective,
  ],
  providers: [
    { provide: PROFILE_DETAIL_HOST, useExisting: forwardRef(() => AdminSupplierProfilesPageComponent) },
    DatePipe,
  ],
  templateUrl: './admin-supplier-profiles-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './admin-supplier-profiles-page.component.scss',
})
export class AdminSupplierProfilesPageComponent implements OnInit, ProfileDetailHost {
  private readonly detailRouter = inject(Router);
  private readonly notify = inject(NotifyService);
  /** A profile detail page (child route) is shown instead of the list; the modals stay available for it. */
  readonly detailActive = signal(false);
  readonly profileMutations = new Subject<ProfileMutationEvent>();
  /** Profile of the last row / detail action, announced with the mutation it led to. */
  private actionProfileId: string | null = null;

  readonly createModalOpen = signal(false);
  readonly editModalOpen = signal(false);
  readonly deleteModalOpen = signal(false);
  readonly customDataModalOpen = signal(false);

  readonly pageTitle = $localize`:@@featureAdminSupplierProfiles-title:Supplier profiles`;
  readonly addProfileAriaLabel = $localize`:@@featureAdminSupplierProfiles-add:Add`;
  readonly searchPlaceholder = $localize`:@@featureAdminSupplierProfiles-searchPlaceholder:Search supplier profiles`;

  private readonly facade = inject(AdminSupplierProfilesFacade);
  private readonly profilesService = inject(AdminSupplierProfilesService);
  private readonly capabilitiesFacade = inject(BillingCapabilitiesFacade);
  /** Accounting module active: suppliers get a default expense account. */
  readonly accountingEnabled = toSignal(this.capabilitiesFacade.accountingEnabled$, { initialValue: false });
  private readonly destroyRef = inject(DestroyRef);
  private readonly datePipe = inject(DatePipe);

  readonly countryOptions = BILLING_COUNTRY_OPTIONS;
  /** Search + page + size → `GET /admin/billing/supplier-profiles?limit&offset&search` (replace-page; URL q / p / n). */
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

  readonly profiles = toSignal(this.facade.profiles$, { initialValue: [] as AdminSupplierProfileListItem[] });
  readonly customDataSaving = toSignal(this.customDataSaving$, { initialValue: false });

  readonly columns: FpcTableColumn<AdminSupplierProfileListItem>[] = [
    {
      id: 'status',
      label: $localize`:@@featureAdminSupplierProfiles-colStatus:Status`,
      type: 'state',
      state: (profile) => profileCompleteState(profile.isComplete),
    },
    {
      id: 'name',
      label: $localize`:@@featureAdminSupplierProfiles-colSupplier:Supplier`,
      value: (profile) => this.profilePrimaryTitle(profile),
      required: true,
      priority: 1,
    },
    {
      id: 'supplierNumber',
      label: $localize`:@@featureAdminSupplierProfiles-colSupplierNumber:Supplier no.`,
      value: (profile) => profile.supplierNumber ?? '',
      mono: true,
      priority: 1,
    },
    {
      id: 'email',
      label: $localize`:@@featureAdminSupplierProfiles-colEmail:Email`,
      value: (profile) => profile.email ?? '',
      priority: 2,
    },
    {
      id: 'contact',
      label: $localize`:@@featureAdminProfiles-colContact:Contact`,
      value: (profile) => this.profileSecondaryName(profile) ?? '',
      priority: 3,
    },
    {
      id: 'country',
      label: $localize`:@@featureAdminProfiles-colCountry:Country`,
      value: (profile) => this.profileCountryLabel(profile.country),
      priority: 3,
    },
    {
      id: 'updated',
      label: $localize`:@@featureAdminProfiles-colUpdated:Updated`,
      value: (profile) => profile.updatedAt,
      priority: 3,
    },
    {
      id: 'trust',
      label: $localize`:@@featureProfileTrust-colTrust:Trust`,
      value: (profile) =>
        profile.trustScore != null
          ? `${getCustomerTrustLevelLabel(profile.trustLevel)} (${profile.trustScore})`
          : getCustomerTrustLevelLabel(null),
      priority: 2,
    },
  ];

  readonly deleteLabel = DB_DL_DELETE;
  /** Accessible names of the custom-data row inputs (no visible label): "Key 1", "Value <key>". */
  readonly customDataKeyLabel = $localize`:@@featureAdminSupplierProfiles-customDataKeyPlaceholder:Key`;
  readonly customDataAddLabel = $localize`:@@featureAdminSupplierProfiles-customDataAdd:Add line`;
  readonly customDataEmptyText = $localize`:@@featureAdminSupplierProfiles-customDataNone:No custom data yet.`;
  private readonly customDataEntryWord = $localize`:@@featureAdminSupplierProfiles-customDataItem:Entry`;
  readonly customDataItemLabel = (row: { key: string }, index: number): string =>
    row.key.trim() || `${this.customDataEntryWord} ${index + 1}`;
  readonly customDataValueLabel = $localize`:@@featureAdminSupplierProfiles-customDataValuePlaceholder:Value`;
  readonly bulkDeleteTitle = $localize`:@@featureAdminSupplierProfiles-bulkDeleteTitle:Delete supplier profiles?`;

  readonly selected = signal<readonly string[]>([]);
  readonly confirmBulkDelete = signal(false);
  readonly selectedProfiles = computed(() => {
    const ids = new Set(this.selected());

    return this.profiles().filter((profile) => ids.has(profile.id));
  });
  readonly bulkDeleteMessage = computed(
    () =>
      $localize`:@@featureAdminSupplierProfiles-bulkDeleteMessage:${this.selectedProfiles().length}:count: selected supplier profiles will be deleted. This action cannot be undone.`,
  );
  readonly rowMenu = (): FpcMenuItem[] => [
    dbOpenItem(),
    { id: 'custom-data', label: DB_DL_CUSTOM_DATA, icon: 'database' },
    { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
    { id: 'delete', label: this.deleteLabel, icon: 'trash', danger: true, dividerBefore: true },
    dbCopyIdItem(),
  ];

  createForm: SupplierProfileDto = this.emptyForm();
  editForm: SupplierProfileDto & {
    id: string;
    supplierNumber?: string;
    datevCreditorNumber?: number | null;
    vatIdValidationStatus?: VatIdValidationStatus;
    vatIdValidatedAt?: string | null;
  } = this.emptyEditForm();
  profileToDelete: AdminSupplierProfileListItem | null = null;
  customDataProfile: AdminSupplierProfileListItem | null = null;
  customDataProfileId = '';
  customDataOriginal: Record<string, string> = {};
  customDataRows: Array<{ key: string; value: string; existingKey: boolean }> = [];
  customDataLoading = signal(false);

  /** Row click / "Open": the detail page of the profile (child route). */
  openDetail(profile: { id: string }): void {
    void this.detailRouter.navigate(['/administration/supplier-profiles', profile.id]);
  }

  /** {@link ProfileDetailHost}: the detail page reuses the row actions (and their modals). */
  runProfileAction(action: ProfileHostAction, profile: { id: string }): void {
    this.onRowAction(profile as AdminSupplierProfileListItem, action);
  }

  private announce(type: ProfileMutationEvent['type']): void {
    if (this.actionProfileId) this.profileMutations.next({ type, id: this.actionProfileId });
  }

  ngOnInit(): void {
    this.capabilitiesFacade.loadCapabilities();
    this.registerModalCloseWatchers();
  }

  onRowAction(profile: AdminSupplierProfileListItem, action: string): void {
    this.actionProfileId = profile.id;

    if (action === 'open') {
      this.openDetail(profile);

      return;
    }

    if (action === 'custom-data') this.openCustomDataModal(profile);
    else if (action === 'edit') this.openEditModal(profile);
    else if (action === 'delete') this.openDeleteModal(profile);
    else if (action === 'copy-id') fpcCopyText(profile.id);
  }

  /** Bulk Delete: one `delete` per supplier profile (same endpoint + authorization as the row Delete). */
  async deleteSelected(): Promise<void> {
    const profiles = this.selectedProfiles();

    if (profiles.length === 0) return;

    const result = await fpcRunBulk(profiles, (profile) => firstValueFrom(this.profilesService.delete(profile.id)));

    this.notify.result(dbBulkSummary(result, (profile) => this.profilePrimaryTitle(profile)));
    this.selected.set([]);
    this.paging.reload();
  }

  profileUpdatedAt(profile: AdminSupplierProfileListItem): string {
    return profile.updatedAt;
  }

  openCreateModal(): void {
    this.facade.clearMutationError();
    this.resetCreateForm();
    showBillingModal(this.createModalOpen);
  }

  openEditModal(profile: AdminSupplierProfileListItem): void {
    this.facade.clearMutationError();
    this.profilesService.getById(profile.id).subscribe({
      next: (full) => {
        this.editForm = {
          id: full.id,
          supplierNumber: full.supplierNumber,
          datevCreditorNumber: full.datevCreditorNumber ?? null,
          firstName: full.firstName ?? '',
          lastName: full.lastName ?? '',
          company: full.company ?? '',
          customerType: full.customerType ?? 'business',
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
          defaultExpenseAccountNumber: full.defaultExpenseAccountNumber ?? '',
          ourCustomerNumber: full.ourCustomerNumber ?? '',
        };
        showBillingModal(this.editModalOpen);
      },
    });
  }

  openDeleteModal(profile: AdminSupplierProfileListItem): void {
    this.facade.clearMutationError();
    this.profileToDelete = profile;
    showBillingModal(this.deleteModalOpen);
  }

  openCustomDataModal(profile: AdminSupplierProfileListItem): void {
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

  submitCreate(): void {
    this.facade.createProfile(withOptionalCountry(this.withExpenseAccount(this.createForm)));
  }

  submitEdit(): void {
    if (!this.editForm.id) return;

    const {
      id,
      supplierNumber: _supplierNumber,
      datevCreditorNumber: _datevCreditorNumber,
      vatIdValidationStatus: _status,
      vatIdValidatedAt: _validatedAt,
      ...dto
    } = this.editForm;

    this.facade.updateProfile(id, withOptionalCountry(this.withExpenseAccount(dto)));
  }

  /** Default expense account: trimmed, empty cleared (`null`); omitted while accounting is off. */
  private withExpenseAccount<T extends SupplierProfileDto>(dto: T): T {
    const next: T = { ...dto, ourCustomerNumber: dto.ourCustomerNumber?.trim() || null };

    if (!this.accountingEnabled()) {
      delete next.defaultExpenseAccountNumber;

      return next;
    }

    next.defaultExpenseAccountNumber = dto.defaultExpenseAccountNumber?.trim() || null;

    return next;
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

  formatDate(value?: string): string {
    if (!value) return '-';

    return formatBillingDate(value, '-');
  }

  datevCreditorNumberDisplay(value: number | null | undefined): string {
    if (value == null) {
      return $localize`:@@featureAdminSupplierProfiles-datevCreditorNotAssigned:Not assigned yet`;
    }

    return String(value);
  }

  profilePrimaryTitle(profile: AdminSupplierProfileListItem): string {
    const company = profile.company?.trim();

    if (company) {
      return company;
    }

    return this.profilePersonName(profile) || profile.email?.trim() || getUnavailableLabel();
  }

  profileSecondaryName(profile: AdminSupplierProfileListItem): string | null {
    if (!profile.company?.trim()) {
      return null;
    }

    return this.profilePersonName(profile) || null;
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

  private profilePersonName(profile: AdminSupplierProfileListItem): string {
    return [profile.firstName, profile.lastName].filter(Boolean).join(' ').trim();
  }

  private emptyForm(): SupplierProfileDto {
    return {
      firstName: '',
      lastName: '',
      company: '',
      customerType: 'business',
      vatId: '',
      email: '',
      addressLine1: '',
      addressLine2: '',
      postalCode: '',
      city: '',
      state: '',
      country: DEFAULT_BILLING_COUNTRY_CODE,
      phone: '',
      defaultExpenseAccountNumber: '',
      ourCustomerNumber: '',
    };
  }

  private emptyEditForm(): SupplierProfileDto & {
    id: string;
    supplierNumber?: string;
    datevCreditorNumber?: number | null;
    vatIdValidationStatus?: VatIdValidationStatus;
    vatIdValidatedAt?: string | null;
  } {
    return {
      id: '',
      supplierNumber: '',
      datevCreditorNumber: null,
      ...this.emptyForm(),
      vatIdValidationStatus: 'none',
      vatIdValidatedAt: null,
    };
  }

  private resetCreateForm(): void {
    this.createForm = this.emptyForm();
  }

  private resetEditForm(): void {
    this.editForm = this.emptyEditForm();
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
        this.notify.success($localize`:@@featureAdminSupplierProfiles-toastCreated:Supplier profile created.`);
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
        this.notify.success($localize`:@@featureAdminSupplierProfiles-toastUpdated:Supplier profile saved.`);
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
        this.notify.success($localize`:@@featureAdminSupplierProfiles-toastDeleted:Supplier profile deleted.`);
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
