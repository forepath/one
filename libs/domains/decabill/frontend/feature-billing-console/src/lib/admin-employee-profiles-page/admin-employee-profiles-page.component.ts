import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
  forwardRef,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterOutlet } from '@angular/router';
import {
  AdminEmployeeProfilesFacade,
  AdminEmployeeProfilesService,
  EmployeeProfileFacade,
  type AdminEmployeeProfileDetail,
  type AdminEmployeeProfileListItem,
  type CreateAdminEmployeeProfileDto,
  type EmployeeProfileDto,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  fpcRunBulk,
  FpcSpinnerComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcItemCardComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
  FpcCollapsibleCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { finalize, firstValueFrom, Subject } from 'rxjs';

import { BillingAdminUserSelectComponent } from '../billing-admin-user-select/billing-admin-user-select.component';
import { BILLING_COUNTRY_OPTIONS, DEFAULT_BILLING_COUNTRY_CODE } from '../billing-country-options';
import { formatBillingDate, formatBillingMoney } from '../billing-format';
import { showBillingModal, watchBillingMutationModalClose } from '../billing-modal';
import { getCountryDisplayName, getCustomerTrustLevelLabel, getUnavailableLabel } from '../billing-status-labels';
import { OutputLanguageFieldComponent } from '../document-delivery/output-language-field/output-language-field.component';
import { LinkedDocumentsComponent } from '../documents/linked-documents/linked-documents.component';
import {
  PROFILE_DETAIL_HOST,
  type ProfileDetailHost,
  type ProfileHostAction,
  type ProfileMutationEvent,
} from '../profile-detail/profile-detail-host';
import {
  CatalogCurrencyPricesComponent,
  catalogPriceRows,
  catalogPricesPayload,
  type CatalogPriceRow,
} from '../shared/catalog-currency-prices/catalog-currency-prices.component';
import { CurrencySelectComponent } from '../shared/currency-select/currency-select.component';
import {
  DB_DL_CUSTOM_DATA,
  DB_DL_DELETE,
  DB_DL_EDIT,
  dbBulkSummary,
  dbCopyIdItem,
  dbOpenItem,
} from '../shared/data-list';
import { dbServerPaging } from '../shared/server-paging';
import { profileCompleteState } from '../shared/table-states';

/** Accounts that can get an employee profile. */
const STAFF_ROLES: readonly string[] = ['admin', 'manager'];

type EmployeeEditForm = EmployeeProfileDto & { id: string; employeeNumber: string };

/** Internal hourly cost rate as edited: amount as typed (empty = no rate), currency, explicit other-currency rates. */
interface EmployeeRateForm {
  amount: string | number | null;
  currency: string;
  prices: CatalogPriceRow[];
  /** The profile had a rate when the form was opened (an empty amount then removes it). */
  hadRate: boolean;
}

/** Rate amount of the form as a number, or null when empty / not a number. */
function rateAmount(form: EmployeeRateForm): number | null {
  const text = String(form.amount ?? '')
    .trim()
    .replace(',', '.');

  if (text === '') return null;

  const amount = Number(text);

  return Number.isFinite(amount) ? amount : null;
}

/**
 * Rate fields of a create / update payload: amount + currency + other-currency rates when an amount is set, `null`
 * when the stored rate was cleared, nothing (keep) otherwise.
 */
export function employeeRatePayload(
  form: EmployeeRateForm,
): Pick<EmployeeProfileDto, 'hourlyCostRateNet' | 'hourlyCostRateCurrency' | 'hourlyCostRatePrices'> {
  const amount = rateAmount(form);

  if (amount === null) {
    return form.hadRate ? { hourlyCostRateNet: null } : {};
  }

  const currency = normalizeCurrency(form.currency, DEFAULT_CURRENCY);

  return {
    hourlyCostRateNet: amount,
    hourlyCostRateCurrency: currency,
    hourlyCostRatePrices: catalogPricesPayload(form.prices, currency),
  };
}

/**
 * Administration → Employees (admins only): employee profiles of admin and manager accounts. Same list and actions as
 * the customer profiles, without the customer-only parts (trust score, VAT, currency, payments).
 */
@Component({
  selector: 'framework-admin-employee-profiles-page',
  standalone: true,
  imports: [
    RouterOutlet,
    FpcCollapsibleCardComponent,
    LinkedDocumentsComponent,
    OutputLanguageFieldComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
    FpcItemCardComponent,
    CommonModule,
    FormsModule,
    BillingAdminUserSelectComponent,
    CatalogCurrencyPricesComponent,
    CurrencySelectComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcSpinnerComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './admin-employee-profiles-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './admin-employee-profiles-page.component.scss',
  providers: [{ provide: PROFILE_DETAIL_HOST, useExisting: forwardRef(() => AdminEmployeeProfilesPageComponent) }],
})
export class AdminEmployeeProfilesPageComponent implements OnInit, ProfileDetailHost {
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
  readonly revalueModalOpen = signal(false);

  readonly pageTitle = $localize`:@@featureAdminEmployeeProfiles-title:Employees`;
  readonly addProfileAriaLabel = $localize`:@@featureAdminEmployeeProfiles-add:Add`;
  readonly searchPlaceholder = $localize`:@@featureAdminEmployeeProfiles-searchPlaceholder:Search employees`;
  readonly staffRoles = STAFF_ROLES;

  private readonly facade = inject(AdminEmployeeProfilesFacade);
  private readonly profilesService = inject(AdminEmployeeProfilesService);
  private readonly ownProfileFacade = inject(EmployeeProfileFacade);
  private readonly destroyRef = inject(DestroyRef);

  readonly countryOptions = BILLING_COUNTRY_OPTIONS;
  /** Search + page + size → `GET /admin/billing/employee-profiles?limit&offset&search` (replace-page; URL q / p / n). */
  readonly paging = dbServerPaging(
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

  readonly profiles = toSignal(this.facade.profiles$, { initialValue: [] as AdminEmployeeProfileListItem[] });
  readonly customDataSaving = toSignal(this.customDataSaving$, { initialValue: false });

  readonly columns: FpcTableColumn<AdminEmployeeProfileListItem>[] = [
    {
      id: 'status',
      label: $localize`:@@featureAdminEmployeeProfiles-colStatus:Status`,
      type: 'state',
      state: (profile) => profileCompleteState(profile.isComplete),
    },
    {
      id: 'name',
      label: $localize`:@@featureAdminEmployeeProfiles-colEmployee:Employee`,
      value: (profile) => this.profilePrimaryTitle(profile),
      required: true,
      priority: 1,
    },
    {
      id: 'employeeNumber',
      label: $localize`:@@featureAdminEmployeeProfiles-colEmployeeNumber:Employee no.`,
      value: (profile) => profile.employeeNumber ?? '',
      mono: true,
      priority: 1,
    },
    {
      id: 'account',
      label: $localize`:@@featureAdminEmployeeProfiles-colAccount:Account`,
      value: (profile) => profile.userEmail ?? '',
      priority: 2,
    },
    {
      id: 'role',
      label: $localize`:@@featureAdminEmployeeProfiles-colRole:Role`,
      value: (profile) => this.roleLabel(profile),
      priority: 2,
    },
    {
      id: 'email',
      label: $localize`:@@featureAdminEmployeeProfiles-colEmail:Email`,
      value: (profile) => profile.email ?? '',
      priority: 3,
    },
    {
      id: 'internalRate',
      label: $localize`:@@featureAdminEmployeeProfiles-colInternalRate:Internal rate`,
      value: (profile) => this.internalRateLabel(profile),
      priority: 2,
    },
    {
      id: 'country',
      label: $localize`:@@featureAdminProfiles-colCountry:Country`,
      value: (profile) => getCountryDisplayName(profile.country),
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
  readonly formerLabel = $localize`:@@featureAdminEmployeeProfiles-former:Former`;
  readonly formerTitle = $localize`:@@featureAdminEmployeeProfiles-formerTitle:The account is no longer an admin or manager, or was deleted`;
  /** Accessible names of the custom-data row inputs (no visible label): "Key 1", "Value <key>". */
  readonly customDataKeyLabel = $localize`:@@featureAdminEmployeeProfiles-customDataKeyPlaceholder:Key`;
  readonly customDataAddLabel = $localize`:@@featureAdminEmployeeProfiles-customDataAdd:Add line`;
  readonly customDataEmptyText = $localize`:@@featureAdminEmployeeProfiles-customDataNone:No custom data yet.`;
  private readonly customDataEntryWord = $localize`:@@featureAdminEmployeeProfiles-customDataItem:Entry`;
  readonly customDataItemLabel = (row: { key: string }, index: number): string =>
    row.key.trim() || `${this.customDataEntryWord} ${index + 1}`;
  readonly customDataValueLabel = $localize`:@@featureAdminEmployeeProfiles-customDataValuePlaceholder:Value`;
  readonly bulkDeleteTitle = $localize`:@@featureAdminEmployeeProfiles-bulkDeleteTitle:Delete employee profiles?`;
  readonly revalueLabel = $localize`:@@featureAdminEmployeeProfiles-revalue:Revalue hours`;
  readonly noRateLabel = $localize`:@@featureAdminEmployeeProfiles-noRate:None`;

  /** Revalue hours: the profile, optional date range, busy flag, error in the modal (the result is a toast). */
  revalueProfile: AdminEmployeeProfileListItem | null = null;
  revalueFrom = '';
  revalueTo = '';
  readonly revaluing = signal(false);
  readonly revalueError = signal<string | null>(null);

  readonly selected = signal<readonly string[]>([]);
  readonly confirmBulkDelete = signal(false);
  readonly selectedProfiles = computed(() => {
    const ids = new Set(this.selected());

    return this.profiles().filter((profile) => ids.has(profile.id));
  });
  readonly bulkDeleteMessage = computed(
    () =>
      $localize`:@@featureAdminEmployeeProfiles-bulkDeleteMessage:${this.selectedProfiles().length}:count: selected employee profiles will be deleted. This action cannot be undone.`,
  );
  readonly rowMenu = (): FpcMenuItem[] => [
    dbOpenItem(),
    { id: 'custom-data', label: DB_DL_CUSTOM_DATA, icon: 'database' },
    { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
    { id: 'revalue', label: this.revalueLabel, icon: 'arrow-repeat' },
    { id: 'delete', label: this.deleteLabel, icon: 'trash', danger: true, dividerBefore: true },
    dbCopyIdItem(),
  ];

  createForm: CreateAdminEmployeeProfileDto = this.emptyCreateForm();
  editForm: EmployeeEditForm = this.emptyEditForm();
  createRate: EmployeeRateForm = this.emptyRateForm();
  editRate: EmployeeRateForm = this.emptyRateForm();
  profileToDelete: AdminEmployeeProfileListItem | null = null;
  customDataProfile: AdminEmployeeProfileListItem | null = null;
  customDataProfileId = '';
  customDataOriginal: Record<string, string> = {};
  customDataRows: Array<{ key: string; value: string; existingKey: boolean }> = [];
  customDataLoading = signal(false);

  /** Row click / "Open": the detail page of the profile (child route). */
  openDetail(profile: { id: string }): void {
    void this.detailRouter.navigate(['/administration/employee-profiles', profile.id]);
  }

  /** {@link ProfileDetailHost}: the detail page reuses the row actions (and their modals). */
  runProfileAction(action: ProfileHostAction, profile: { id: string }): void {
    this.onRowAction(profile as AdminEmployeeProfileListItem, action);
  }

  private announce(type: ProfileMutationEvent['type']): void {
    if (this.actionProfileId) this.profileMutations.next({ type, id: this.actionProfileId });
  }

  ngOnInit(): void {
    this.registerModalCloseWatchers();
  }

  onRowAction(profile: AdminEmployeeProfileListItem, action: string): void {
    this.actionProfileId = profile.id;

    if (action === 'open') {
      this.openDetail(profile);

      return;
    }

    if (action === 'custom-data') this.openCustomDataModal(profile);
    else if (action === 'edit') this.openEditModal(profile);
    else if (action === 'revalue') this.openRevalueModal(profile);
    else if (action === 'delete') this.openDeleteModal(profile);
    else if (action === 'copy-id') fpcCopyText(profile.id);
  }

  /** Bulk Delete: one `delete` per employee profile (same endpoint + authorization as the row Delete). */
  async deleteSelected(): Promise<void> {
    const profiles = this.selectedProfiles();

    if (profiles.length === 0) return;

    const result = await fpcRunBulk(profiles, (profile) => firstValueFrom(this.profilesService.delete(profile.id)));

    this.notify.result(dbBulkSummary(result, (profile) => this.profilePrimaryTitle(profile)));
    this.selected.set([]);
    this.paging.reload();
    // The own profile may have been among them (top-bar employee number).
    this.ownProfileFacade.loadEmployeeProfile();
  }

  openCreateModal(): void {
    this.facade.clearMutationError();
    this.createForm = this.emptyCreateForm();
    this.createRate = this.emptyRateForm();
    showBillingModal(this.createModalOpen);
  }

  openEditModal(profile: AdminEmployeeProfileListItem): void {
    this.facade.clearMutationError();
    this.profilesService.getById(profile.id).subscribe({
      next: (full) => {
        this.editForm = {
          id: full.id,
          employeeNumber: full.employeeNumber,
          firstName: full.firstName ?? '',
          lastName: full.lastName ?? '',
          email: full.email ?? '',
          addressLine1: full.addressLine1 ?? '',
          addressLine2: full.addressLine2 ?? '',
          postalCode: full.postalCode ?? '',
          city: full.city ?? '',
          state: full.state ?? '',
          country: full.country ?? DEFAULT_BILLING_COUNTRY_CODE,
          phone: full.phone ?? '',
          language: full.language ?? null,
        };
        this.editRate = this.rateFormOf(full);
        showBillingModal(this.editModalOpen);
      },
    });
  }

  openRevalueModal(profile: AdminEmployeeProfileListItem): void {
    this.revalueProfile = profile;
    this.revalueFrom = '';
    this.revalueTo = '';
    this.revalueError.set(null);
    showBillingModal(this.revalueModalOpen);
  }

  /** Values the hours of the employee in the range again at the current rate (none: hours lose their cost). */
  submitRevalue(): void {
    const profile = this.revalueProfile;

    if (!profile || this.revaluing()) return;

    const dto = {
      ...(this.revalueFrom ? { from: this.revalueFrom } : {}),
      ...(this.revalueTo ? { to: this.revalueTo } : {}),
    };

    this.revaluing.set(true);
    this.revalueError.set(null);
    this.profilesService
      .revalue(profile.id, dto)
      .pipe(finalize(() => this.revaluing.set(false)))
      .subscribe({
        next: (result) => {
          this.notify.success(
            $localize`:@@featureAdminEmployeeProfiles-revalueDone:Hours of ${this.profilePrimaryTitle(profile)}:name: revalued: ${result.valued}:valued: valued, ${result.cleared}:cleared: without a rate.`,
          );
          this.revalueModalOpen.set(false);
          this.revalueProfile = null;
          this.announce('revalued');
        },
        error: (error: unknown) => {
          const message = (error as { error?: { message?: unknown } })?.error?.message;

          this.revalueError.set(
            typeof message === 'string' && message
              ? message
              : $localize`:@@featureAdminEmployeeProfiles-revalueFailed:The hours could not be revalued.`,
          );
        },
      });
  }

  openDeleteModal(profile: AdminEmployeeProfileListItem): void {
    this.facade.clearMutationError();
    this.profileToDelete = profile;
    showBillingModal(this.deleteModalOpen);
  }

  openCustomDataModal(profile: AdminEmployeeProfileListItem): void {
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
        this.customDataRows = Object.entries(customData).map(([key, value]) => ({ key, value, existingKey: true }));
        this.customDataLoading.set(false);
      },
      error: () => this.customDataLoading.set(false),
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
    if (!this.createForm.userId) return;

    this.facade.createProfile({ ...this.createForm, ...employeeRatePayload(this.createRate) });
  }

  submitEdit(): void {
    if (!this.editForm.id) return;

    const { id, employeeNumber: _employeeNumber, ...dto } = this.editForm;

    // '' clears a field (also the country) on employee profiles.
    this.facade.updateProfile(id, { ...dto, ...employeeRatePayload(this.editRate) });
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

  /** Internal hourly cost rate of a list row (`EUR 45.00`), or "None". */
  internalRateLabel(profile: AdminEmployeeProfileListItem): string {
    if (profile.hourlyCostRateNet === null || profile.hourlyCostRateNet === undefined) return this.noRateLabel;

    return formatBillingMoney(profile.hourlyCostRateNet, profile.hourlyCostRateCurrency);
  }

  formatDate(value?: string): string {
    if (!value) return '-';

    return formatBillingDate(value, '-');
  }

  profilePrimaryTitle(profile: AdminEmployeeProfileListItem): string {
    const name = [profile.firstName, profile.lastName]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(' ');

    return name || profile.email?.trim() || profile.userEmail?.trim() || getUnavailableLabel();
  }

  /** Current role of the account (Admin / Manager / User), or "Deleted account". */
  roleLabel(profile: AdminEmployeeProfileListItem): string {
    switch (profile.userRole) {
      case 'admin':
        return $localize`:@@featureAdminEmployeeProfiles-roleAdmin:Admin`;
      case 'manager':
        return $localize`:@@featureAdminEmployeeProfiles-roleManager:Manager`;
      case 'user':
        return $localize`:@@featureAdminEmployeeProfiles-roleUser:User`;
      default:
        return $localize`:@@featureAdminEmployeeProfiles-roleDeleted:Deleted account`;
    }
  }

  private emptyFields(): EmployeeProfileDto {
    return {
      firstName: '',
      lastName: '',
      email: '',
      addressLine1: '',
      addressLine2: '',
      postalCode: '',
      city: '',
      state: '',
      country: DEFAULT_BILLING_COUNTRY_CODE,
      phone: '',
      language: null,
    };
  }

  private emptyRateForm(): EmployeeRateForm {
    return { amount: '', currency: DEFAULT_CURRENCY, prices: [], hadRate: false };
  }

  private rateFormOf(profile: AdminEmployeeProfileDetail): EmployeeRateForm {
    const hadRate = profile.hourlyCostRateNet !== null && profile.hourlyCostRateNet !== undefined;

    return {
      amount: hadRate ? String(profile.hourlyCostRateNet) : '',
      currency: normalizeCurrency(profile.hourlyCostRateCurrency, DEFAULT_CURRENCY),
      prices: catalogPriceRows(profile.hourlyCostRatePrices),
      hadRate,
    };
  }

  private emptyCreateForm(): CreateAdminEmployeeProfileDto {
    return { userId: '', ...this.emptyFields() };
  }

  private emptyEditForm(): EmployeeEditForm {
    return { id: '', employeeNumber: '', ...this.emptyFields() };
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
        this.notify.success($localize`:@@featureAdminEmployeeProfiles-toastCreated:Employee profile created.`);
        this.createForm = this.emptyCreateForm();
        this.createRate = this.emptyRateForm();
        reloadProfiles();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.updating$,
      error$: this.mutationError$,
      open: this.editModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.notify.success($localize`:@@featureAdminEmployeeProfiles-toastUpdated:Employee profile saved.`);
        this.announce('updated');
        this.editForm = this.emptyEditForm();
        this.editRate = this.emptyRateForm();
        reloadProfiles();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.deleting$,
      error$: this.mutationError$,
      open: this.deleteModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.notify.success($localize`:@@featureAdminEmployeeProfiles-toastDeleted:Employee profile deleted.`);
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
