import { CommonModule } from '@angular/common';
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
import { Router, RouterOutlet } from '@angular/router';
import type { AdminSupplierProfileListItem } from '@decabill/profiles-api';
import { type AdminSupplierProfileDetail, PROFILES_LIVE_AREAS } from '@decabill/profiles-api';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import { getUnavailableLabel } from '@forepath/decabill/frontend/ui-texts';
import {
  DB_DL_DELETE,
  dbBulkSummary,
  dbCopyIdItem,
  DB_DL_CUSTOM_DATA,
  DB_DL_EDIT,
  dbOpenItem,
} from '@forepath/decabill/frontend/ui-texts';
import {
  CONSOLE_CAPABILITIES,
  COUNTRIES,
  LinkedDocumentsDirective,
} from '@forepath/decabill/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { fpcServerPaging } from '@forepath/shared/frontend/ui-components';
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
  FpcTableCellDirective,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcCollapsibleCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { liveReload } from '@forepath/shared/frontend/util-live';
import { showModal, watchMutationModalClose } from '@forepath/shared/frontend/util-modal-flow';
import { firstValueFrom, Subject } from 'rxjs';

import { CustomDataDialogComponent } from '../../components/custom-data-dialog/custom-data-dialog.component';
import { ProfileConflictDialogComponent } from '../../components/profile-conflict-dialog/profile-conflict-dialog.component';
import { SupplierProfileFieldsComponent } from '../../components/supplier-profile-fields/supplier-profile-fields.component';
import {
  PROFILE_DETAIL_HOST,
  type ProfileDetailHost,
  type ProfileHostAction,
  type ProfileMutationEvent,
} from '../../constants/profile-detail-host.tokens';
import { creditorNumberLabel } from '../../labels/datev-number.labels';
import { getCustomerTrustLevelLabel, profileCompleteState } from '../../labels/profile-states.labels';
import { AdminSupplierProfilesFacade } from '../../state/admin-supplier-profiles/admin-supplier-profiles.facade';
import { SupplierDetailsFacade } from '../../state/supplier-details/supplier-details.facade';
import type { CustomDataChange, StoredCustomData } from '../../types/custom-data.types';
import type { SupplierProfileForm } from '../../types/profile-forms.types';
import type { SupplierProfileDto } from '../../types/profile-requests.types';
import {
  emptySupplierForm,
  supplierValues,
  toSupplierForm,
  toSupplierRequest,
  toSupplierValues,
} from '../../utils/supplier-form.utils';

@Component({
  selector: 'decabill-admin-supplier-profiles-page',
  standalone: true,
  imports: [
    CommonModule,
    CustomDataDialogComponent,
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
    SupplierProfileFieldsComponent,
  ],
  providers: [{ provide: PROFILE_DETAIL_HOST, useExisting: forwardRef(() => AdminSupplierProfilesPageComponent) }],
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
  private readonly details = inject(SupplierDetailsFacade);
  private readonly capabilities = inject(CONSOLE_CAPABILITIES);
  private readonly destroyRef = inject(DestroyRef);
  readonly countryOptions = inject(COUNTRIES);
  private readonly countryNames = new Map(this.countryOptions.map(({ code, name }) => [code, name]));
  /** Search + page + size → `GET /admin/billing/supplier-profiles?limit&offset&search` (replace-page; URL q / p / n). */
  readonly paging = fpcServerPaging(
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
  readonly conflict = toSignal(this.facade.conflict$, { initialValue: null });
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
  createForm = emptySupplierForm();
  editForm: SupplierProfileForm = emptySupplierForm();
  profileToDelete: AdminSupplierProfileListItem | null = null;
  customDataProfile: AdminSupplierProfileListItem | null = null;
  /** `null` while it loads. */
  readonly customData = signal<StoredCustomData | null>(null);
  /** As it was when the edit dialog was opened. */
  readonly editStored = signal<AdminSupplierProfileDetail | null>(null);
  readonly toEditValues = toSupplierValues;
  readonly formatDate = formatBillingDate;
  readonly datevCreditorNumberDisplay = creditorNumberLabel;

  constructor() {
    liveReload(PROFILES_LIVE_AREAS.suppliers, () => this.facade.refresh());
  }

  readonly rowMenu = (): FpcMenuItem[] => [
    dbOpenItem(),
    { id: 'custom-data', label: DB_DL_CUSTOM_DATA, icon: 'database' },
    { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
    { id: 'delete', label: this.deleteLabel, icon: 'trash', danger: true, dividerBefore: true },
    dbCopyIdItem(),
  ];

  readonly readEditValues = (): SupplierProfileDto => supplierValues(this.editForm);

  /** Row click / "Open": the detail page of the profile (child route). */
  openDetail(profile: { id: string }): void {
    void this.detailRouter.navigate(['/administration/supplier-profiles', profile.id]);
  }

  /** {@link ProfileDetailHost}: the detail page reuses the row actions (and their modals). */
  runProfileAction(action: ProfileHostAction, profile: { id: string }): void {
    this.onRowAction(profile as AdminSupplierProfileListItem, action);
  }

  ngOnInit(): void {
    this.capabilities.load();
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

    const result = await fpcRunBulk(profiles, (profile) => firstValueFrom(this.details.delete(profile.id)));

    this.notify.result(dbBulkSummary(result, (profile) => this.profilePrimaryTitle(profile)));
    this.selected.set([]);
    this.paging.reload();
  }

  openCreateModal(): void {
    this.facade.clearMutationError();
    this.resetCreateForm();
    showModal(this.createModalOpen);
  }

  openEditModal(profile: AdminSupplierProfileListItem): void {
    this.facade.clearMutationError();
    this.details.getById(profile.id).subscribe({
      next: (full) => {
        this.fillEdit(full);
        showModal(this.editModalOpen);
      },
    });
  }

  openDeleteModal(profile: AdminSupplierProfileListItem): void {
    this.facade.clearMutationError();
    this.profileToDelete = profile;
    showModal(this.deleteModalOpen);
  }

  openCustomDataModal(profile: AdminSupplierProfileListItem): void {
    this.facade.clearMutationError();
    this.customDataProfile = profile;
    this.customData.set(null);
    showModal(this.customDataModalOpen);
    this.details.getById(profile.id).subscribe({
      next: (full) => this.customData.set(full),
      error: () => this.customData.set({ customData: {}, customDataVersion: '' }),
    });
  }

  submitCreate(): void {
    this.facade.createProfile(toSupplierRequest(this.createForm, this.capabilities.isAccountingEnabled()));
  }

  submitEdit(): void {
    const stored = this.editStored();

    if (!stored) return;

    const profile = toSupplierRequest(this.editForm, this.capabilities.isAccountingEnabled());

    this.facade.updateProfile(stored.id, profile, stored.version);
  }

  /** Goes on with what is saved now, and with my changes if the person wants them. */
  continueEdit(values: SupplierProfileDto): void {
    const current = this.conflict();

    if (!current) return;

    this.fillEdit(current);
    Object.assign(this.editForm, values);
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
    return this.countryName(country);
  }

  private announce(type: ProfileMutationEvent['type']): void {
    if (this.actionProfileId) this.profileMutations.next({ type, id: this.actionProfileId });
  }

  private profilePersonName(profile: AdminSupplierProfileListItem): string {
    return [profile.firstName, profile.lastName].filter(Boolean).join(' ').trim();
  }

  private countryName(country: string | null | undefined): string {
    const code = country?.trim();

    return code ? (this.countryNames.get(code) ?? code) : $localize`:@@featureBilling-countryNotAvailable:N/A`;
  }

  private fillEdit(full: AdminSupplierProfileDetail): void {
    this.editStored.set(full);
    this.editForm = toSupplierForm(full);
  }

  private resetCreateForm(): void {
    this.createForm = emptySupplierForm();
  }

  private resetEditForm(): void {
    this.editForm = emptySupplierForm();
  }

  private resetCustomDataForm(): void {
    this.customDataProfile = null;
  }

  private registerModalCloseWatchers(): void {
    // The current page again (replace-page), so search / page / size stay.
    const reloadProfiles = (): void => this.paging.reload();

    watchMutationModalClose({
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
    watchMutationModalClose({
      loading$: this.updating$,
      error$: this.facade.refusal$,
      open: this.editModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.notify.success($localize`:@@featureAdminSupplierProfiles-toastUpdated:Supplier profile saved.`);
        this.announce('updated');
        this.resetEditForm();
        reloadProfiles();
      },
    });
    watchMutationModalClose({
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
    watchMutationModalClose({
      loading$: this.customDataSaving$,
      error$: this.facade.refusal$,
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
