import { CommonModule } from '@angular/common';
import type { WritableSignal } from '@angular/core';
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
import { Router, RouterOutlet } from '@angular/router';
import type { AdminEmployeeProfileListItem } from '@decabill/profiles-api';
import { type AdminEmployeeProfileDetail, PROFILES_LIVE_AREAS } from '@decabill/profiles-api';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import {
  DB_DL_CUSTOM_DATA,
  DB_DL_DELETE,
  DB_DL_EDIT,
  dbBulkSummary,
  dbCopyIdItem,
  dbOpenItem,
} from '@forepath/decabill/frontend/ui-texts';
import {
  AccountSelectDirective,
  COUNTRIES,
  LinkedDocumentsDirective,
} from '@forepath/decabill/frontend/util-contributor-host';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { fpcServerPaging } from '@forepath/shared/frontend/ui-components';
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
  FpcTableCellDirective,
  type FpcMenuItem,
  FpcCollapsibleCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { liveReload } from '@forepath/shared/frontend/util-live';
import { showModal, watchMutationModalClose } from '@forepath/shared/frontend/util-modal-flow';
import type { Observable } from 'rxjs';
import { firstValueFrom, Subject } from 'rxjs';

import { CustomDataDialogComponent } from '../../components/custom-data-dialog/custom-data-dialog.component';
import { EmployeeProfileFieldsComponent } from '../../components/employee-profile-fields/employee-profile-fields.component';
import { ProfileConflictDialogComponent } from '../../components/profile-conflict-dialog/profile-conflict-dialog.component';
import { RevalueHoursDialogComponent } from '../../components/revalue-hours-dialog/revalue-hours-dialog.component';
import {
  PROFILE_DETAIL_HOST,
  type ProfileDetailHost,
  type ProfileHostAction,
  type ProfileMutationEvent,
} from '../../constants/profile-detail-host.tokens';
import { AdminEmployeeProfilesFacade } from '../../state/admin-employee-profiles/admin-employee-profiles.facade';
import { EmployeeDetailsFacade } from '../../state/employee-details/employee-details.facade';
import { EmployeeProfileFacade } from '../../state/employee-profile/employee-profile.facade';
import type { CustomDataChange, StoredCustomData } from '../../types/custom-data.types';
import type { EmployeeProfileForm, EmployeeRateForm, EmployeeValues } from '../../types/profile-forms.types';
import type { CreateAdminEmployeeProfileDto } from '../../types/profile-requests.types';
import { emptyEmployeeForm, employeeValues, toEmployeeForm, toEmployeeValues } from '../../utils/employee-form.utils';
import { employeeColumns, employeeRoleLabel, employeeTitle } from '../../utils/employee-list.utils';
import { emptyRateForm, employeeRatePayload, toRateForm } from '../../utils/employee-rate.utils';

/** Accounts that can get an employee profile. */
const STAFF_ROLES: readonly string[] = ['admin', 'manager'];

/**
 * Administration → Employees (admins only): employee profiles of admin and manager accounts. Same list and actions as
 * the customer profiles, without the customer-only parts (trust score, VAT, currency, payments).
 */
@Component({
  selector: 'decabill-admin-employee-profiles-page',
  standalone: true,
  imports: [
    AccountSelectDirective,
    CommonModule,
    CustomDataDialogComponent,
    EmployeeProfileFieldsComponent,
    FpcAlertComponent,
    FpcBadgeComponent,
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
    RevalueHoursDialogComponent,
    RouterOutlet,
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
  private readonly details = inject(EmployeeDetailsFacade);
  private readonly ownProfileFacade = inject(EmployeeProfileFacade);
  private readonly destroyRef = inject(DestroyRef);
  readonly countryOptions = inject(COUNTRIES);
  private readonly countryNames = new Map(this.countryOptions.map(({ code, name }) => [code, name]));
  /** Search + page + size → `GET /admin/billing/employee-profiles?limit&offset&search` (replace-page; URL q / p / n). */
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
  readonly conflict = toSignal(this.facade.conflict$, { initialValue: null });
  readonly profiles = toSignal(this.facade.profiles$, { initialValue: [] as AdminEmployeeProfileListItem[] });
  readonly customDataSaving = toSignal(this.customDataSaving$, { initialValue: false });
  readonly columns = employeeColumns(this.countryNames);
  readonly profilePrimaryTitle = employeeTitle;
  readonly roleLabel = employeeRoleLabel;
  readonly deleteLabel = DB_DL_DELETE;
  readonly formerLabel = $localize`:@@featureAdminEmployeeProfiles-former:Former`;
  readonly formerTitle = $localize`:@@featureAdminEmployeeProfiles-formerTitle:The account is no longer an admin or manager, or was deleted`;
  readonly bulkDeleteTitle = $localize`:@@featureAdminEmployeeProfiles-bulkDeleteTitle:Delete employee profiles?`;
  readonly revalueLabel = $localize`:@@featureAdminEmployeeProfiles-revalue:Revalue hours`;
  /** Revalue hours: the profile, optional date range, busy flag, error in the modal (the result is a toast). */
  revalueProfile: AdminEmployeeProfileListItem | null = null;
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
  createForm: CreateAdminEmployeeProfileDto = emptyEmployeeForm();
  editForm: EmployeeProfileForm = emptyEmployeeForm();
  createRate: EmployeeRateForm = emptyRateForm();
  editRate: EmployeeRateForm = emptyRateForm();
  profileToDelete: AdminEmployeeProfileListItem | null = null;
  customDataProfile: AdminEmployeeProfileListItem | null = null;
  /** `null` while it loads. */
  readonly customData = signal<StoredCustomData | null>(null);
  /** As it was when the edit dialog was opened. */
  readonly editStored = signal<AdminEmployeeProfileDetail | null>(null);
  readonly toEditValues = toEmployeeValues;
  readonly formatDate = formatBillingDate;

  constructor() {
    liveReload(PROFILES_LIVE_AREAS.employees, () => this.facade.refresh());
  }

  readonly rowMenu = (): FpcMenuItem[] => [
    dbOpenItem(),
    { id: 'custom-data', label: DB_DL_CUSTOM_DATA, icon: 'database' },
    { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
    { id: 'revalue', label: this.revalueLabel, icon: 'arrow-repeat' },
    { id: 'delete', label: this.deleteLabel, icon: 'trash', danger: true, dividerBefore: true },
    dbCopyIdItem(),
  ];

  readonly readEditValues = (): EmployeeValues => employeeValues(this.editForm, this.editRate);

  /** Row click / "Open": the detail page of the profile (child route). */
  openDetail(profile: { id: string }): void {
    void this.detailRouter.navigate(['/administration/employee-profiles', profile.id]);
  }

  /** {@link ProfileDetailHost}: the detail page reuses the row actions (and their modals). */
  runProfileAction(action: ProfileHostAction, profile: { id: string }): void {
    this.onRowAction(profile as AdminEmployeeProfileListItem, action);
  }

  announce(type: ProfileMutationEvent['type']): void {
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

    const result = await fpcRunBulk(profiles, (profile) => firstValueFrom(this.details.delete(profile.id)));

    this.notify.result(dbBulkSummary(result, (profile) => this.profilePrimaryTitle(profile)));
    this.selected.set([]);
    this.paging.reload();
    // The own profile may have been among them (top-bar employee number).
    this.ownProfileFacade.loadEmployeeProfile();
  }

  openCreateModal(): void {
    this.facade.clearMutationError();
    this.createForm = emptyEmployeeForm();
    this.createRate = emptyRateForm();
    showModal(this.createModalOpen);
  }

  openEditModal(profile: AdminEmployeeProfileListItem): void {
    this.facade.clearMutationError();
    this.details.getById(profile.id).subscribe({
      next: (full) => {
        this.fillEdit(full);
        showModal(this.editModalOpen);
      },
    });
  }

  openRevalueModal(profile: AdminEmployeeProfileListItem): void {
    this.revalueProfile = profile;
    showModal(this.revalueModalOpen);
  }

  openDeleteModal(profile: AdminEmployeeProfileListItem): void {
    this.facade.clearMutationError();
    this.profileToDelete = profile;
    showModal(this.deleteModalOpen);
  }

  openCustomDataModal(profile: AdminEmployeeProfileListItem): void {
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
    if (!this.createForm.userId) return;

    this.facade.createProfile({ ...this.createForm, ...employeeRatePayload(this.createRate) });
  }

  submitEdit(): void {
    const stored = this.editStored();

    if (!stored) return;

    const { id: _id, employeeNumber: _employeeNumber, ...dto } = this.editForm;

    // '' clears a field (also the country) on employee profiles.
    this.facade.updateProfile(stored.id, { ...dto, ...employeeRatePayload(this.editRate) }, stored.version);
  }

  /** Goes on with what is saved now, and with my changes if the person wants them. */
  continueEdit({ rateAmount, rateCurrency, ratePrices, ...fields }: EmployeeValues): void {
    const current = this.conflict();

    if (!current) return;

    this.fillEdit(current);
    Object.assign(this.editForm, fields);
    Object.assign(this.editRate, { amount: rateAmount, currency: rateCurrency, prices: ratePrices });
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

  private fillEdit(full: AdminEmployeeProfileDetail): void {
    this.editStored.set(full);
    this.editForm = toEmployeeForm(full);
    this.editRate = toRateForm(full);
  }

  private resetCustomDataForm(): void {
    this.customDataProfile = null;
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
      $localize`:@@featureAdminEmployeeProfiles-toastCreated:Employee profile created.`,
      () => {
        this.createForm = emptyEmployeeForm();
        this.createRate = emptyRateForm();
        reloadProfiles();
      },
    );
    closeAfter(
      this.updating$,
      this.facade.refusal$,
      this.editModalOpen,
      $localize`:@@featureAdminEmployeeProfiles-toastUpdated:Employee profile saved.`,
      () => {
        this.announce('updated');
        this.editForm = emptyEmployeeForm();
        this.editRate = emptyRateForm();
        reloadProfiles();
      },
    );
    closeAfter(
      this.deleting$,
      this.mutationError$,
      this.deleteModalOpen,
      $localize`:@@featureAdminEmployeeProfiles-toastDeleted:Employee profile deleted.`,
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
        this.resetCustomDataForm();
      },
    );
  }
}
