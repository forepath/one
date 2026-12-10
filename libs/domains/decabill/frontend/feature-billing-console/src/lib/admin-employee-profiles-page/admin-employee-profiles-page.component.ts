import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AdminEmployeeProfilesFacade,
  AdminEmployeeProfilesService,
  EmployeeProfileFacade,
  type AdminEmployeeProfileListItem,
  type CreateAdminEmployeeProfileDto,
  type EmployeeProfileDto,
} from '@forepath/decabill/frontend/data-access-billing-console';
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
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  fpcRunBulk,
  FpcSpinnerComponent,
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
} from '@forepath/shared/frontend/ui-components';
import { firstValueFrom } from 'rxjs';

import { BillingAdminUserSelectComponent } from '../billing-admin-user-select/billing-admin-user-select.component';
import { BILLING_COUNTRY_OPTIONS, DEFAULT_BILLING_COUNTRY_CODE } from '../billing-country-options';
import { formatBillingDate } from '../billing-format';
import { showBillingModal, watchBillingMutationModalClose } from '../billing-modal';
import { getCountryDisplayName, getUnavailableLabel } from '../billing-status-labels';
import {
  DB_DL_CUSTOM_DATA,
  DB_DL_DELETE,
  DB_DL_EDIT,
  dbBulkSummary,
  dbCopyIdItem,
  type DbBulkResult,
} from '../shared/data-list';
import { dbServerPaging } from '../shared/server-paging';
import { profileCompleteState } from '../shared/table-states';

/** Accounts that can get an employee profile. */
const STAFF_ROLES: readonly string[] = ['admin', 'manager'];

type EmployeeEditForm = EmployeeProfileDto & { id: string; employeeNumber: string };

/**
 * Administration → Employees (admins only): employee profiles of admin and manager accounts. Same list and actions as
 * the customer profiles, without the customer-only parts (trust score, VAT, currency, payments).
 */
@Component({
  selector: 'framework-admin-employee-profiles-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    BillingAdminUserSelectComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcButtonComponent,
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    FpcSpinnerComponent,
    FpcTableCellDirective,
  ],
  templateUrl: './admin-employee-profiles-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrls: ['./admin-employee-profiles-page.component.scss'],
})
export class AdminEmployeeProfilesPageComponent implements OnInit {
  readonly createModalOpen = signal(false);
  readonly editModalOpen = signal(false);
  readonly deleteModalOpen = signal(false);
  readonly customDataModalOpen = signal(false);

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
  readonly error$ = this.facade.error$;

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
  ];

  readonly deleteLabel = DB_DL_DELETE;
  readonly formerLabel = $localize`:@@featureAdminEmployeeProfiles-former:Former`;
  readonly formerTitle = $localize`:@@featureAdminEmployeeProfiles-formerTitle:The account is no longer an admin or manager, or was deleted`;
  /** Accessible names of the custom-data row inputs (no visible label): "Key 1", "Value <key>". */
  readonly customDataKeyLabel = $localize`:@@featureAdminEmployeeProfiles-customDataKeyPlaceholder:Key`;
  readonly customDataValueLabel = $localize`:@@featureAdminEmployeeProfiles-customDataValuePlaceholder:Value`;
  readonly bulkDeleteTitle = $localize`:@@featureAdminEmployeeProfiles-bulkDeleteTitle:Delete employee profiles?`;

  readonly selected = signal<readonly string[]>([]);
  readonly confirmBulkDelete = signal(false);
  readonly bulkResult = signal<DbBulkResult | null>(null);
  readonly selectedProfiles = computed(() => {
    const ids = new Set(this.selected());

    return this.profiles().filter((profile) => ids.has(profile.id));
  });
  readonly bulkDeleteMessage = computed(
    () =>
      $localize`:@@featureAdminEmployeeProfiles-bulkDeleteMessage:${this.selectedProfiles().length}:count: selected employee profiles will be deleted. This action cannot be undone.`,
  );
  readonly rowMenu = (): FpcMenuItem[] => [
    { id: 'custom-data', label: DB_DL_CUSTOM_DATA, icon: 'database' },
    { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
    { id: 'delete', label: this.deleteLabel, icon: 'trash', danger: true, dividerBefore: true },
    dbCopyIdItem(),
  ];

  createForm: CreateAdminEmployeeProfileDto = this.emptyCreateForm();
  editForm: EmployeeEditForm = this.emptyEditForm();
  profileToDelete: AdminEmployeeProfileListItem | null = null;
  customDataProfile: AdminEmployeeProfileListItem | null = null;
  customDataProfileId = '';
  customDataOriginal: Record<string, string> = {};
  customDataRows: Array<{ key: string; value: string; existingKey: boolean }> = [];
  customDataLoading = signal(false);

  ngOnInit(): void {
    this.registerModalCloseWatchers();
  }

  onRowAction(profile: AdminEmployeeProfileListItem, action: string): void {
    if (action === 'custom-data') this.openCustomDataModal(profile);
    else if (action === 'edit') this.openEditModal(profile);
    else if (action === 'delete') this.openDeleteModal(profile);
    else if (action === 'copy-id') fpcCopyText(profile.id);
  }

  /** Bulk Delete: one `delete` per employee profile (same endpoint + authorization as the row Delete). */
  async deleteSelected(): Promise<void> {
    const profiles = this.selectedProfiles();

    if (profiles.length === 0) return;

    const result = await fpcRunBulk(profiles, (profile) => firstValueFrom(this.profilesService.delete(profile.id)));

    this.bulkResult.set(dbBulkSummary(result, (profile) => this.profilePrimaryTitle(profile)));
    this.selected.set([]);
    this.paging.reload();
    // The own profile may have been among them (top-bar employee number).
    this.ownProfileFacade.loadEmployeeProfile();
  }

  openCreateModal(): void {
    this.createForm = this.emptyCreateForm();
    showBillingModal(this.createModalOpen);
  }

  openEditModal(profile: AdminEmployeeProfileListItem): void {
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
        };
        showBillingModal(this.editModalOpen);
      },
    });
  }

  openDeleteModal(profile: AdminEmployeeProfileListItem): void {
    this.profileToDelete = profile;
    showBillingModal(this.deleteModalOpen);
  }

  openCustomDataModal(profile: AdminEmployeeProfileListItem): void {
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

    this.facade.createProfile(this.createForm);
  }

  submitEdit(): void {
    if (!this.editForm.id) return;

    const { id, employeeNumber: _employeeNumber, ...dto } = this.editForm;

    // '' clears a field (also the country) on employee profiles.
    this.facade.updateProfile(id, dto);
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
      error$: this.error$,
      open: this.createModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.createForm = this.emptyCreateForm();
        reloadProfiles();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.updating$,
      error$: this.error$,
      open: this.editModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.editForm = this.emptyEditForm();
        reloadProfiles();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.deleting$,
      error$: this.error$,
      open: this.deleteModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.profileToDelete = null;
        reloadProfiles();
      },
    });
    watchBillingMutationModalClose({
      loading$: this.customDataSaving$,
      error$: this.error$,
      open: this.customDataModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => this.resetCustomDataForm(),
    });
  }
}
