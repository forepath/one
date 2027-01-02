import { CommonModule } from '@angular/common';
import { Component, computed, DestroyRef, inject, OnInit, signal, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  MetersFacade,
  ServiceTypesFacade,
  ServiceTypesService,
  normalizeAllowedProviders,
  providersAreCompatible,
  type AttachedMeterResponse,
  type CreateServiceTypeDto,
  type DeclaredMeterDefinition,
  type MeterResponse,
  type ProviderDetail,
  type ProviderEnvDefaultField,
  type ServiceTypeResponse,
  type UpdateServiceTypeDto,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  DB_DL_DELETE,
  dbBulkSummary,
  dbCopyIdItem,
  type DbBulkResult,
  DB_DL_EDIT,
} from '@forepath/decabill/frontend/ui-texts';
import { NotifyService } from '@forepath/shared/frontend/data-access-notification-center';
import { watchMutationFeedback } from '@forepath/shared/frontend/data-access-notification-center';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcInputGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  fpcRunBulk,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcItemCardComponent,
  FpcBadgeComponent,
  FpcListEditorComponent,
  FpcListEditorItemActionsDirective,
  FpcListEditorItemDirective,
  FpcMoneyPipe,
  FpcMultiSelectComponent,
  type FpcMultiSelectOption,
  FpcFormTextDirective,
  FpcCollapsibleCardComponent,
} from '@forepath/shared/frontend/ui-components';
import { showModal, watchMutationModalClose } from '@forepath/shared/frontend/util-modal-flow';
import {
  catchError,
  concat,
  firstValueFrom,
  forkJoin,
  map,
  type Observable,
  of,
  type Subscription,
  switchMap,
  take,
  tap,
} from 'rxjs';

import { BILLING_MULTI_SELECT_LABELS } from '../billing-multi-select';
import { getProviderDisplayName } from '../billing-status-labels';
import { ProvidersNavComponent } from '../providers-nav/providers-nav.component';
import {
  CatalogCurrencyPricesComponent,
  MeterOverridePriceRows,
  type CatalogPriceRow,
} from '../shared/catalog-currency-prices/catalog-currency-prices.component';
import {
  applyMeterIncludedUsageOverride,
  applyMeterOverridePrices,
  applyMeterUnitPriceOverride,
  attachMeterPayload,
  cloneAttachedMeters,
  hasMeterAttachmentChanges,
  isMeterDraftRow,
  MeterAttachmentSaveError,
  meterAttachmentChanges,
  type MeterDraftRow,
  type MeterEditorRow,
  meterExtraCurrenciesText,
  meterIncludedUsageText,
  MeterRowExpansion,
  saveMeterAttachments,
  toPendingAttachedMeter,
} from '../shared/meter-attachments/meter-attachments';
import { MeterCustomerCloudOverrideComponent } from '../shared/meter-attachments/meter-customer-cloud-override/meter-customer-cloud-override.component';
import { dbServerPaging, type DbPageQuery } from '../shared/server-paging';
import { activeState } from '../shared/table-states';

type ServiceTypeFormMode = 'create' | 'edit';

/** Sentinel value for the persistent None option in the multi-select. */
const NONE_PROVIDER_SENTINEL = '';

@Component({
  selector: 'framework-billing-service-types-page',
  standalone: true,
  imports: [
    MeterCustomerCloudOverrideComponent,
    FpcCollapsibleCardComponent,
    ProvidersNavComponent,
    CatalogCurrencyPricesComponent,
    FpcFormTextDirective,
    FpcMultiSelectComponent,
    FpcMoneyPipe,
    FpcItemCardComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
    FpcListEditorItemActionsDirective,
    FpcBadgeComponent,
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcInputGroupComponent,
    FpcFormFieldComponent,
    FpcConfirmDialogComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcEmptyStateComponent,
    FpcPageHeaderComponent,
  ],
  templateUrl: './service-types-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './service-types-page.component.scss',
})
export class ServiceTypesPageComponent implements OnInit {
  /** Required / inherited meters cannot be detached: no remove action on their rows. */
  readonly meterRemovable = (row: MeterEditorRow): boolean => isMeterDraftRow(row) || !row.required;
  readonly createModalOpen = signal(false);
  readonly editModalOpen = signal(false);
  readonly deleteConfirmModalOpen = signal(false);

  readonly pageTitle = $localize`:@@featureServiceTypes-title:Service providers`;
  readonly noMetersAttachedText = $localize`:@@featureServiceTypes-noMetersYet:No meters attached yet.`;
  readonly meterItemLabel = (row: MeterEditorRow): string => (isMeterDraftRow(row) ? this.newMeterLabel : row.name);
  readonly newMeterLabel = $localize`:@@featureServiceTypes-newMeterRow:New meter`;
  readonly editMeterLabel = DB_DL_EDIT;
  /** Rows of the meter list editor: the attached meters plus, after the header "+", one draft row (meter select). */
  readonly meterDraftOpen: Record<string, boolean> = { create: false, edit: false };
  private readonly meterDraftRow: MeterDraftRow = { draft: true };
  private readonly meterRowsCache = new Map<
    string,
    { source: AttachedMeterResponse[]; draft: boolean; rows: MeterEditorRow[] }
  >();
  /** Override inputs as typed (per mode and meter); the working copy holds the parsed values. */
  private readonly meterEdits = new Map<string, { price?: string; included?: string }>();
  /** Rows whose override fields are shown (row pencil); collapsed by default. */
  readonly meterExpansion = new MeterRowExpansion();
  readonly isMeterDraft = isMeterDraftRow;
  readonly meterIncludedUsageText = meterIncludedUsageText;
  readonly meterExtraCurrenciesText = meterExtraCurrenciesText;
  readonly addServiceProviderAriaLabel = $localize`:@@featureServiceTypes-add:Add service provider`;
  readonly searchPlaceholder = $localize`:@@featureServiceTypes-searchPlaceholder:Search providers`;

  private readonly facade = inject(ServiceTypesFacade);
  private readonly serviceTypesService = inject(ServiceTypesService);
  private readonly metersFacade = inject(MetersFacade);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  readonly createProviderDefaultsExpanded = signal(false);
  readonly editProviderDefaultsExpanded = signal(false);
  readonly noneProviderLabel = $localize`:@@featureServiceTypes-noneProvider:None`;
  readonly noneProviderValue = NONE_PROVIDER_SENTINEL;
  readonly editProviderDefaultsTouched = signal(false);
  /** The table page of service types (server paging; the API returns no total, so one extra row tells "has next"). */
  readonly serviceTypes = signal<ServiceTypeResponse[]>([]);
  readonly serviceTypesHasNext = signal(false);
  readonly serviceTypesLoading = signal(false);
  readonly serviceTypesError = signal<string | null>(null);
  private serviceTypesRequest?: Subscription;
  /** Search / page / page size of the table; every change loads one page from the API. */
  readonly paging = dbServerPaging((query) => this.loadServiceTypesPage(query), { url: '' });
  private readonly providerDetails = toSignal(this.facade.getProviderDetails$(), {
    initialValue: [] as ProviderDetail[],
  });
  readonly providerDetails$ = this.facade.getProviderDetails$();
  readonly providerDetailsLoading$ = this.facade.getProviderDetailsLoading$();
  readonly loadingAny$ = this.facade.getServiceTypesLoadingAny$();
  readonly error$ = this.facade.getServiceTypesError$();
  readonly mutationError$ = this.facade.getServiceTypesMutationError$();
  readonly creating$ = this.facade.getServiceTypesCreating$();
  readonly updating$ = this.facade.getServiceTypesUpdating$();
  readonly deleting$ = this.facade.getServiceTypesDeleting$();
  readonly activeMeters$ = this.metersFacade
    .getMeters$()
    .pipe(map((meters) => meters.filter((meter) => meter.isActive)));

  readonly columns: FpcTableColumn<ServiceTypeResponse>[] = [
    {
      id: 'status',
      label: $localize`:@@featureServiceTypes-colStatus:Status`,
      type: 'state',
      state: (st) => activeState(st.isActive),
    },
    {
      id: 'name',
      label: $localize`:@@featureServiceTypes-colName:Service provider`,
      value: (st) => st.name,
      required: true,
      priority: 1,
    },
    {
      id: 'providers',
      label: $localize`:@@featureAddons-colProviders:Providers`,
      value: (st) => this.providersListLabel(st, this.providerDetails()),
      priority: 1,
    },
    { id: 'key', label: $localize`:@@featureAddons-colKey:Key`, value: (st) => st.key, mono: true, priority: 3 },
  ];

  readonly deleteLabel = DB_DL_DELETE;
  readonly activateLabel = $localize`:@@featureMeters-bulkActivate:Activate`;
  readonly deactivateLabel = $localize`:@@featureMeters-bulkDeactivate:Deactivate`;
  readonly bulkDeleteTitle = $localize`:@@featureServiceTypes-bulkDeleteTitle:Delete service providers?`;

  readonly selected = signal<readonly string[]>([]);
  readonly confirmBulkDelete = signal(false);
  readonly selectedServiceTypes = computed(() => {
    const ids = new Set(this.selected());

    return this.serviceTypes().filter((st) => ids.has(st.id));
  });
  readonly bulkDeleteMessage = computed(
    () =>
      $localize`:@@featureServiceTypes-bulkDeleteMessage:${this.selectedServiceTypes().length}:count: selected service providers will be deleted. Providers still used by service plans are reported and left as they are.`,
  );
  readonly rowMenu = (): FpcMenuItem[] => [
    { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
    { id: 'delete', label: this.deleteLabel, icon: 'trash', danger: true, dividerBefore: true },
    dbCopyIdItem(),
  ];

  /** Multi-select model; includes None sentinel or real provider ids (first = primary). */
  createSelectedProviders: string[] = [NONE_PROVIDER_SENTINEL];
  editSelectedProviders: string[] = [NONE_PROVIDER_SENTINEL];

  createForm: CreateServiceTypeDto & { providerDefaults: Record<string, string> } = {
    key: '',
    name: '',
    description: '',
    provider: null,
    allowedProviders: [],
    disallowStatutoryWithdrawal: false,
    isActive: true,
    providerDefaults: {},
  };
  editForm: UpdateServiceTypeDto & {
    id: string;
    providerDefaults: Record<string, string>;
    providerDefaultsConfigured: Record<string, boolean>;
  } = {
    id: '',
    name: '',
    description: '',
    provider: null,
    allowedProviders: [],
    disallowStatutoryWithdrawal: false,
    isActive: true,
    providerDefaults: {},
    providerDefaultsConfigured: {},
  };
  serviceTypeToDelete: ServiceTypeResponse | null = null;

  createAttachedMeters: AttachedMeterResponse[] = [];
  /** Working copy of the edited service type's meters: changes are saved with the modal's Save. */
  editAttachedMeters: AttachedMeterResponse[] = [];
  /** The edited service type's meters as loaded (the modal's Save sends the difference to the working copy). */
  private editMeterSnapshot: AttachedMeterResponse[] = [];
  /** Currency prices of the meter overrides being edited (per modal and meter). */
  readonly overridePrices = new MeterOverridePriceRows();
  /** Currency prices of the customer cloud meter overrides being edited (per modal and meter). */
  readonly customerCloudOverridePrices = new MeterOverridePriceRows();
  meterAttachLoading = false;
  /** The modal's Save is sending the meter changes. */
  meterSaving = false;
  meterAttachError: string | null = null;

  ngOnInit(): void {
    this.facade.loadProviderDetails();
    this.metersFacade.loadMeters();
    this.registerModalCloseWatchers();
  }

  /** Reloads the current table page (table toolbar refresh). */
  onRefresh(): void {
    this.paging.reload();
  }

  /**
   * Loads one table page: `pageSize + 1` rows from `offset`, the extra row only tells whether a next page exists. An
   * empty page beyond the first (e.g. after deleting its last service type) falls back to the previous page.
   */
  private loadServiceTypesPage(query: DbPageQuery): void {
    this.serviceTypesRequest?.unsubscribe();
    this.serviceTypesLoading.set(true);
    this.serviceTypesRequest = this.serviceTypesService
      .listServiceTypes({
        search: query.search,
        limit: query.pageSize + 1,
        offset: (query.page - 1) * query.pageSize,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (rows) => {
          if (rows.length === 0 && query.page > 1) {
            this.paging.page.set(query.page - 1);

            return;
          }

          this.serviceTypes.set(rows.slice(0, query.pageSize));
          this.serviceTypesHasNext.set(rows.length > query.pageSize);
          this.serviceTypesLoading.set(false);
          this.serviceTypesError.set(null);
        },
        error: (error: unknown) => {
          this.serviceTypesLoading.set(false);
          this.serviceTypesError.set(listErrorMessage(error));
        },
      });
  }

  openCreateModal(): void {
    this.resetCreateForm();
    showModal(this.createModalOpen);
  }

  openEditModal(st: ServiceTypeResponse): void {
    const allowedProviders = this.resolveServiceTypeAllowedProviders(st);

    this.editForm = {
      id: st.id,
      name: st.name,
      description: st.description ?? '',
      provider: allowedProviders[0] ?? null,
      allowedProviders: [...allowedProviders],
      disallowStatutoryWithdrawal: st.disallowStatutoryWithdrawal,
      isActive: st.isActive,
      providerDefaults: {},
      providerDefaultsConfigured: { ...(st.providerDefaultsConfigured ?? {}) },
    };
    this.editSelectedProviders = allowedProviders.length > 0 ? [...allowedProviders] : [NONE_PROVIDER_SENTINEL];
    this.editProviderDefaultsExpanded.set(false);
    this.editProviderDefaultsTouched.set(false);
    this.meterAttachError = null;
    this.meterSaving = false;
    // Reopening discards unsaved meter changes: the loaded meters are the new snapshot and working copy.
    this.setEditAttachedMeters([]);
    this.loadServiceTypeAttachedMeters(st.id);
    showModal(this.editModalOpen);
  }

  openDeleteConfirm(st: ServiceTypeResponse): void {
    this.serviceTypeToDelete = st;
    showModal(this.deleteConfirmModalOpen);
  }

  providerLabel(providerId: string | null | undefined, providers: ProviderDetail[] | null | undefined): string {
    return getProviderDisplayName(providerId, providers);
  }

  /**
   * List column: None, single primary label, or primary + count of additional providers.
   */
  providersListLabel(st: ServiceTypeResponse, providers: ProviderDetail[] | null | undefined): string {
    const allowed = this.resolveServiceTypeAllowedProviders(st);

    if (allowed.length === 0) {
      return this.noneProviderLabel;
    }

    const primaryLabel = this.providerLabel(allowed[0], providers);

    if (allowed.length === 1) {
      return primaryLabel;
    }

    const extraCount = allowed.length - 1;

    return $localize`:@@featureServiceTypes-providersPrimaryPlusCount:${primaryLabel}:primary: (+${extraCount}:extraCount:)`;
  }

  onRowAction(st: ServiceTypeResponse, action: string): void {
    if (action === 'edit') this.openEditModal(st);
    else if (action === 'delete') this.openDeleteConfirm(st);
    else if (action === 'copy-id') fpcCopyText(st.id);
  }

  /** Bulk Activate / Deactivate: one `updateServiceType` per provider whose state changes (same call as Edit). */
  async setActiveSelected(isActive: boolean): Promise<void> {
    const serviceTypes = this.selectedServiceTypes().filter((st) => st.isActive !== isActive);

    if (serviceTypes.length === 0) return;

    const result = await fpcRunBulk(serviceTypes, (st) =>
      firstValueFrom(this.serviceTypesService.updateServiceType(st.id, { isActive })),
    );

    this.finishBulk(dbBulkSummary(result, (st) => st.name));
  }

  /** Bulk Delete: one `deleteServiceType` per provider. */
  async deleteSelected(): Promise<void> {
    const serviceTypes = this.selectedServiceTypes();

    if (serviceTypes.length === 0) return;

    const result = await fpcRunBulk(serviceTypes, (st) =>
      firstValueFrom(this.serviceTypesService.deleteServiceType(st.id)),
    );

    this.finishBulk(dbBulkSummary(result, (st) => st.name));
  }

  private finishBulk(result: DbBulkResult): void {
    this.notify.result(result);
    this.selected.set([]);
    this.paging.reload();
  }

  selectedProvidersFor(mode: ServiceTypeFormMode): string[] {
    return mode === 'create' ? this.createSelectedProviders : this.editSelectedProviders;
  }

  primaryProviderId(mode: ServiceTypeFormMode): string | null {
    const allowed = normalizeAllowedProviders(
      mode === 'create' ? this.createForm.allowedProviders : this.editForm.allowedProviders,
    );

    return allowed[0] ?? null;
  }

  compareProviderId = (left: string | null | undefined, right: string | null | undefined): boolean => left === right;

  readonly multiSelectSearchLabel = BILLING_MULTI_SELECT_LABELS.search;
  readonly multiSelectEmptyLabel = BILLING_MULTI_SELECT_LABELS.empty;

  /** "None" first, then the providers; incompatible ones are disabled (same rule as before). */
  providerMultiOptions(
    mode: ServiceTypeFormMode,
    providers: ProviderDetail[] | null | undefined,
  ): FpcMultiSelectOption[] {
    return [
      { value: NONE_PROVIDER_SENTINEL, label: $localize`:@@featureServiceTypes-noneProvider:None` },
      ...(providers ?? []).map((provider) => ({
        value: provider.id,
        label:
          provider.credentialsConfigured === false
            ? $localize`:@@featureServiceTypes-providerWithoutCredentials:${provider.displayName}:provider: (no credentials)`
            : provider.displayName,
        disabled: this.isProviderOptionDisabled(mode, provider, providers),
      })),
    ];
  }

  isProviderOptionDisabled(
    mode: ServiceTypeFormMode,
    provider: ProviderDetail,
    providerDetails: ProviderDetail[] | null | undefined,
  ): boolean {
    const selected = normalizeAllowedProviders(this.selectedProvidersFor(mode));

    if (selected.length === 0) {
      return false;
    }

    const primaryId = selected[0];

    if (provider.id === primaryId) {
      return false;
    }

    const primary = providerDetails?.find((item) => item.id === primaryId);

    if (!primary) {
      return false;
    }

    return !providersAreCompatible(primary, provider);
  }

  onProvidersSelectionChange(
    mode: ServiceTypeFormMode,
    selectedIds: unknown,
    providerDetails: ProviderDetail[] | null | undefined,
  ): void {
    const previous = this.selectedProvidersFor(mode);
    const nextRaw = Array.isArray(selectedIds) ? selectedIds.map(String) : [];
    const hadNone = previous.includes(NONE_PROVIDER_SENTINEL);
    const hasNone = nextRaw.includes(NONE_PROVIDER_SENTINEL);
    const realNext = normalizeAllowedProviders(nextRaw.filter((id) => id !== NONE_PROVIDER_SENTINEL));

    if (hasNone && !hadNone) {
      this.applyProviderSelection(mode, []);

      return;
    }

    if (hasNone && realNext.length === 0) {
      this.applyProviderSelection(mode, []);

      return;
    }

    let allowed = realNext;

    if (allowed.length > 0 && providerDetails?.length) {
      const primary = providerDetails.find((item) => item.id === allowed[0]);

      if (primary) {
        allowed = allowed.filter((id) => {
          const other = providerDetails.find((item) => item.id === id);

          return other != null && providersAreCompatible(primary, other);
        });
      }
    }

    this.applyProviderSelection(mode, allowed);
  }

  private applyProviderSelection(mode: ServiceTypeFormMode, allowedProviders: string[]): void {
    const normalized = normalizeAllowedProviders(allowedProviders);
    const previousPrimary = this.primaryProviderId(mode);
    const nextPrimary = normalized[0] ?? null;
    const selectionChanged =
      previousPrimary !== nextPrimary ||
      JSON.stringify(mode === 'create' ? this.createForm.allowedProviders : this.editForm.allowedProviders) !==
        JSON.stringify(normalized);

    if (mode === 'create') {
      this.createForm.provider = nextPrimary;
      this.createForm.allowedProviders = [...normalized];
      this.createSelectedProviders = normalized.length > 0 ? [...normalized] : [NONE_PROVIDER_SENTINEL];

      if (selectionChanged) {
        this.createForm.providerDefaults = {};
        this.createProviderDefaultsExpanded.set(false);
      }

      return;
    }

    this.editForm.provider = nextPrimary;
    this.editForm.allowedProviders = [...normalized];
    this.editSelectedProviders = normalized.length > 0 ? [...normalized] : [NONE_PROVIDER_SENTINEL];

    if (selectionChanged) {
      this.editForm.providerDefaults = {};
      this.editForm.providerDefaultsConfigured = {};
      this.editProviderDefaultsExpanded.set(false);
      this.editProviderDefaultsTouched.set(true);
    }
  }

  hasProviderDefaultsSection(mode: ServiceTypeFormMode, providerDetails: ProviderDetail[] | null | undefined): boolean {
    return this.getProviderDefaultsGroups(mode, providerDetails).some((group) => group.fields.length > 0);
  }

  /**
   * Env default fields grouped by selected provider (order matches allowedProviders).
   * Used so multi-provider service types show transparent rounded groups with an intro per provider.
   */
  getProviderDefaultsGroups(
    mode: ServiceTypeFormMode,
    providerDetails: ProviderDetail[] | null | undefined,
  ): Array<{ providerId: string; label: string; fields: ProviderEnvDefaultField[] }> {
    const allowed = normalizeAllowedProviders(
      mode === 'create' ? this.createForm.allowedProviders : this.editForm.allowedProviders,
    );

    return allowed
      .map((providerId) => {
        const detail = providerDetails?.find((item) => item.id === providerId);

        return {
          providerId,
          label: detail?.displayName?.trim() || providerId,
          fields: this.getProviderEnvDefaultFields(providerId, providerDetails),
        };
      })
      .filter((group) => group.fields.length > 0);
  }

  getSelectedProvidersEnvDefaultFields(
    mode: ServiceTypeFormMode,
    providerDetails: ProviderDetail[] | null | undefined,
  ): ProviderEnvDefaultField[] {
    const fields: ProviderEnvDefaultField[] = [];
    const seen = new Set<string>();

    for (const group of this.getProviderDefaultsGroups(mode, providerDetails)) {
      for (const field of group.fields) {
        if (seen.has(field.envKey)) {
          continue;
        }

        seen.add(field.envKey);
        fields.push(field);
      }
    }

    return fields;
  }

  getProviderEnvDefaultFields(
    providerId: string | null | undefined,
    providerDetails: ProviderDetail[] | null | undefined,
  ): ProviderEnvDefaultField[] {
    if (!providerId?.trim()) {
      return [];
    }

    const provider = providerDetails?.find((item) => item.id === providerId);

    return provider?.envDefaultFields ?? [];
  }

  getProviderDeclaredMeters(
    providerId: string | null | undefined,
    providerDetails: ProviderDetail[] | null | undefined,
  ): DeclaredMeterDefinition[] {
    if (!providerId?.trim()) {
      return [];
    }

    const provider = providerDetails?.find((item) => item.id === providerId);

    return provider?.meters ?? [];
  }

  getProviderDefaultValue(mode: ServiceTypeFormMode, envKey: string): string {
    const form = mode === 'create' ? this.createForm : this.editForm;

    return form.providerDefaults[envKey] ?? '';
  }

  setProviderDefaultValue(mode: ServiceTypeFormMode, envKey: string, value: string): void {
    const form = mode === 'create' ? this.createForm : this.editForm;

    if (mode === 'edit') {
      this.editProviderDefaultsTouched.set(true);
    }

    form.providerDefaults = {
      ...form.providerDefaults,
      [envKey]: value,
    };
  }

  isProviderDefaultConfigured(mode: ServiceTypeFormMode, envKey: string): boolean {
    if (mode === 'create') {
      return false;
    }

    return this.editForm.providerDefaultsConfigured[envKey] === true;
  }

  private resolveServiceTypeAllowedProviders(st: ServiceTypeResponse): string[] {
    const fromList = normalizeAllowedProviders(st.allowedProviders);

    if (fromList.length > 0) {
      return fromList;
    }

    return normalizeAllowedProviders(st.provider ? [st.provider] : []);
  }

  attachedMetersFor(mode: ServiceTypeFormMode): AttachedMeterResponse[] {
    return mode === 'create' ? this.createAttachedMeters : this.editAttachedMeters;
  }

  availableMetersForAttach(
    meters: MeterResponse[] | null,
    mode: ServiceTypeFormMode,
    providerDetails: ProviderDetail[] | null | undefined,
  ): MeterResponse[] {
    const attachedIds = new Set(this.attachedMetersFor(mode).map((item) => item.meterId));
    const providerId = this.primaryProviderId(mode);
    const declaredKeys =
      mode === 'create'
        ? new Set(this.getProviderDeclaredMeters(providerId, providerDetails).map((item) => item.key))
        : new Set();

    return (meters ?? []).filter((meter) => !attachedIds.has(meter.id) && !declaredKeys.has(meter.key));
  }

  private setAttachedMeters(mode: ServiceTypeFormMode, meters: AttachedMeterResponse[]): void {
    if (mode === 'create') this.createAttachedMeters = meters;
    else this.editAttachedMeters = meters;
  }

  /** Loaded meters of the edited service type: new snapshot and working copy (unsaved meter changes are dropped). */
  private setEditAttachedMeters(meters: AttachedMeterResponse[]): void {
    this.editMeterSnapshot = cloneAttachedMeters(meters);
    this.editAttachedMeters = cloneAttachedMeters(meters);
    this.overridePrices.reset('edit');
    this.customerCloudOverridePrices.reset('edit');
    this.clearMeterEdits('edit');
    this.meterExpansion.reset('edit');
    this.meterDraftOpen['edit'] = false;
  }

  /** Fresh meter state of the create modal. */
  private resetCreateAttachedMeters(): void {
    this.createAttachedMeters = [];
    this.overridePrices.reset('create');
    this.customerCloudOverridePrices.reset('create');
    this.clearMeterEdits('create');
    this.meterExpansion.reset('create');
    this.meterDraftOpen['create'] = false;
  }

  loadServiceTypeAttachedMeters(serviceTypeId: string): void {
    this.meterAttachLoading = true;
    this.meterAttachError = null;
    this.serviceTypesService
      .listServiceTypeMeters(serviceTypeId)
      .pipe(take(1))
      .subscribe({
        next: (meters) => {
          this.setEditAttachedMeters(meters);
          this.meterAttachLoading = false;
        },
        error: (error: unknown) => {
          this.meterAttachError = this.formatMeterHttpError(error, 'Failed to load service type meters');
          this.meterAttachLoading = false;
        },
      });
  }

  /** Stable rows array (the list editor tracks rows by reference). */
  meterRowsFor(mode: ServiceTypeFormMode): MeterEditorRow[] {
    const source = this.attachedMetersFor(mode);
    const draft = this.meterDraftOpen[mode] === true;
    const cached = this.meterRowsCache.get(mode);

    if (cached && cached.source === source && cached.draft === draft) return cached.rows;

    const rows: MeterEditorRow[] = draft ? [...source, this.meterDraftRow] : [...source];

    this.meterRowsCache.set(mode, { source, draft, rows });

    return rows;
  }

  /** Header "+": opens the draft row (meter select) at the end of the list. */
  openMeterDraft(mode: ServiceTypeFormMode): void {
    this.meterDraftOpen[mode] = true;
  }

  /** Draft row: the picked meter becomes a pending row (saved with the modal's Save); the draft closes. */
  pickDraftMeter(mode: ServiceTypeFormMode, meterId: string, meters: readonly MeterResponse[]): void {
    const meter = meters.find((item) => item.id === meterId);

    if (!meter) return;

    this.setAttachedMeters(mode, [...this.attachedMetersFor(mode), toPendingAttachedMeter(meter, null, null)]);
    this.meterDraftOpen[mode] = false;
  }

  /** Trash of a row: discards the draft row or removes the meter from the working copy (required ones stay). */
  removeMeterRow(mode: ServiceTypeFormMode, index: number): void {
    const row = this.meterRowsFor(mode)[index];

    if (!row) return;

    if (isMeterDraftRow(row)) {
      this.meterDraftOpen[mode] = false;

      return;
    }

    if (!this.meterRemovable(row)) return;

    this.setAttachedMeters(
      mode,
      this.attachedMetersFor(mode).filter((item) => item.meterId !== row.meterId),
    );
    this.meterEdits.delete(`${mode}:${row.meterId}`);
    // A re-added meter starts without override prices.
    this.overridePrices.set(mode, row.meterId, []);
    this.customerCloudOverridePrices.set(mode, row.meterId, []);
  }

  /** Drops the override inputs as typed of a mode (fresh server data, reopened modal). */
  clearMeterEdits(mode: string): void {
    for (const key of [...this.meterEdits.keys()]) {
      if (key.startsWith(`${mode}:`)) this.meterEdits.delete(key);
    }
  }

  meterEditValue(mode: ServiceTypeFormMode, meter: AttachedMeterResponse, field: 'price' | 'included'): string {
    const edit = this.meterEdits.get(`${mode}:${meter.meterId}`)?.[field];

    if (edit !== undefined) return edit;

    return field === 'price'
      ? this.attachedMeterOverrideInput(meter)
      : this.attachedMeterIncludedUsageOverrideInput(meter);
  }

  /** An override input of a row: kept as typed and applied to the working copy. */
  setMeterEdit(
    mode: ServiceTypeFormMode,
    meter: AttachedMeterResponse,
    field: 'price' | 'included',
    value: string,
  ): void {
    const key = `${mode}:${meter.meterId}`;

    this.meterEdits.set(key, { ...this.meterEdits.get(key), [field]: value });

    if (field === 'price') applyMeterUnitPriceOverride(meter, value);
    else applyMeterIncludedUsageOverride(meter, value);
  }

  /** The override's currency prices of a row (working copy). */
  setMeterPrices(mode: ServiceTypeFormMode, meter: AttachedMeterResponse, rows: CatalogPriceRow[]): void {
    this.overridePrices.set(mode, meter.meterId, rows);
    applyMeterOverridePrices(meter, rows);
  }

  /** Row pencil: shows / hides the override fields of a meter row. */
  toggleMeterRow(mode: ServiceTypeFormMode, meter: AttachedMeterResponse): void {
    this.meterExpansion.toggle(mode, meter.meterId);
  }

  isMeterRowOpen(mode: ServiceTypeFormMode, meter: AttachedMeterResponse): boolean {
    return this.meterExpansion.isOpen(mode, meter.meterId);
  }

  /**
   * Modal Save (edit): sends the meter changes (detach, attach, update) and reloads the meters; emits whether all
   * calls succeeded (errors show above the meter list).
   */
  private saveServiceTypeMeterChanges(serviceTypeId: string): Observable<boolean> {
    const changes = meterAttachmentChanges(this.editMeterSnapshot, this.editAttachedMeters);

    if (!hasMeterAttachmentChanges(changes)) return of(true);

    this.meterSaving = true;
    this.meterAttachError = null;

    return concat(
      saveMeterAttachments(
        changes,
        {
          attach: (dto) => this.serviceTypesService.attachServiceTypeMeter(serviceTypeId, dto),
          update: (meterId, dto) => this.serviceTypesService.updateServiceTypeMeter(serviceTypeId, meterId, dto),
          detach: (meterId) => this.serviceTypesService.detachServiceTypeMeter(serviceTypeId, meterId),
        },
        this.overridePrices,
        'edit',
        (update) => (this.editMeterSnapshot = update(this.editMeterSnapshot)),
        this.customerCloudOverridePrices,
      ),
      of(true),
    ).pipe(
      tap(() => {
        this.meterSaving = false;
        this.loadServiceTypeAttachedMeters(serviceTypeId);
      }),
      catchError((error: unknown) => {
        this.meterAttachError =
          error instanceof MeterAttachmentSaveError
            ? this.formatMeterHttpError(error.error, error.fallback)
            : this.formatMeterHttpError(error, 'Failed to save meters');
        this.meterSaving = false;

        return of(false);
      }),
    );
  }

  attachedMeterOverrideInput(meter: AttachedMeterResponse): string {
    return meter.unitPriceNetOverride != null ? String(meter.unitPriceNetOverride) : '';
  }

  attachedMeterIncludedUsageOverrideInput(meter: AttachedMeterResponse): string {
    return meter.includedUsageOverride != null ? String(meter.includedUsageOverride) : '';
  }

  onSubmitCreate(): void {
    if (!this.createForm.key?.trim() || !this.createForm.name?.trim()) return;

    const allowedProviders = normalizeAllowedProviders(this.createForm.allowedProviders);
    const provider = allowedProviders[0] ?? null;
    const providerDefaults = this.buildProviderDefaultsForSubmit('create');

    this.facade.createServiceType({
      key: this.createForm.key.trim(),
      name: this.createForm.name.trim(),
      description: this.createForm.description?.trim() || undefined,
      provider,
      allowedProviders,
      disallowStatutoryWithdrawal: this.createForm.disallowStatutoryWithdrawal ?? false,
      isActive: this.createForm.isActive ?? true,
      ...(Object.keys(providerDefaults).length > 0 ? { providerDefaults } : {}),
    });
  }

  /** Edit Save: the meter changes first (detach, attach, update), then the service type itself. */
  onSubmitEdit(): void {
    if (!this.editForm.id || this.meterSaving) return;

    const id = this.editForm.id;
    const allowedProviders = normalizeAllowedProviders(this.editForm.allowedProviders);
    const provider = allowedProviders[0] ?? null;
    const providerDefaults = this.buildProviderDefaultsForSubmit('edit');
    const dto = {
      name: this.editForm.name,
      description: this.editForm.description,
      provider,
      allowedProviders,
      disallowStatutoryWithdrawal: this.editForm.disallowStatutoryWithdrawal,
      isActive: this.editForm.isActive,
      ...(this.editProviderDefaultsTouched() ? { providerDefaults } : {}),
    };

    this.saveServiceTypeMeterChanges(id)
      .pipe(take(1))
      .subscribe((saved) => {
        if (saved) this.facade.updateServiceType(id, dto);
      });
  }

  confirmDelete(): void {
    if (!this.serviceTypeToDelete) return;

    this.facade.deleteServiceType(this.serviceTypeToDelete.id);
  }

  private buildProviderDefaultsForSubmit(mode: ServiceTypeFormMode): Record<string, string> {
    const form = mode === 'create' ? this.createForm : this.editForm;
    const result: Record<string, string> = {};

    for (const [key, value] of Object.entries(form.providerDefaults)) {
      const trimmed = value?.trim() ?? '';

      if (trimmed) {
        result[key] = trimmed;
      }
    }

    return result;
  }

  private flushPendingCreateMeters(pendingMeters?: AttachedMeterResponse[]): void {
    const pending = pendingMeters ?? [...this.createAttachedMeters];

    if (pending.length === 0) {
      return;
    }

    this.facade
      .getSelectedServiceType$()
      .pipe(
        take(1),
        switchMap((serviceType) => {
          if (!serviceType) {
            return of(null);
          }

          return forkJoin(
            pending.map((meter) =>
              this.serviceTypesService
                .attachServiceTypeMeter(
                  serviceType.id,
                  attachMeterPayload(meter, this.overridePrices, 'create', this.customerCloudOverridePrices),
                )
                .pipe(catchError(() => of(null))),
            ),
          );
        }),
        take(1),
      )
      .subscribe();
  }

  private formatMeterHttpError(error: unknown, fallback: string): string {
    if (error && typeof error === 'object' && 'error' in error) {
      const body = (error as { error?: unknown }).error;

      if (typeof body === 'string' && body.trim()) {
        return body.trim();
      }

      if (body && typeof body === 'object' && 'message' in body) {
        const message = (body as { message?: unknown }).message;

        if (typeof message === 'string' && message.trim()) {
          return message.trim();
        }

        if (Array.isArray(message) && message.length > 0) {
          return message.map(String).join(', ');
        }
      }
    }

    return fallback;
  }

  private resetCreateForm(): void {
    this.createForm = {
      key: '',
      name: '',
      description: '',
      provider: null,
      allowedProviders: [],
      disallowStatutoryWithdrawal: false,
      isActive: true,
      providerDefaults: {},
    };
    this.createSelectedProviders = [NONE_PROVIDER_SENTINEL];
    this.createProviderDefaultsExpanded.set(false);
    this.resetCreateAttachedMeters();
    this.meterAttachError = null;
  }

  private resetEditForm(): void {
    this.editForm = {
      id: '',
      name: '',
      description: '',
      provider: null,
      allowedProviders: [],
      disallowStatutoryWithdrawal: false,
      isActive: true,
      providerDefaults: {},
      providerDefaultsConfigured: {},
    };
    this.editSelectedProviders = [NONE_PROVIDER_SENTINEL];
    this.editProviderDefaultsExpanded.set(false);
    this.editProviderDefaultsTouched.set(false);
    this.setEditAttachedMeters([]);
    this.meterAttachError = null;
  }

  private registerModalCloseWatchers(): void {
    // The provider modals show no inline store error: failed saves / deletes become error toasts (the modal stays open).
    for (const loading$ of [this.creating$, this.updating$, this.deleting$]) {
      watchMutationFeedback({
        loading$,
        error$: this.mutationError$,
        notify: this.notify,
        destroyRef: this.destroyRef,
      });
    }

    watchMutationModalClose({
      loading$: this.creating$,
      error$: this.mutationError$,
      open: this.createModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        const pendingMeters = [...this.createAttachedMeters];

        this.notify.success($localize`:@@featureServiceTypes-createdToast:Service provider created.`);
        this.resetCreateForm();
        this.paging.reload();
        this.flushPendingCreateMeters(pendingMeters);
      },
    });
    watchMutationModalClose({
      loading$: this.updating$,
      error$: this.mutationError$,
      open: this.editModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.notify.success($localize`:@@featureServiceTypes-savedToast:Service provider saved.`);
        this.resetEditForm();
        this.paging.reload();
      },
    });
    watchMutationModalClose({
      loading$: this.deleting$,
      error$: this.mutationError$,
      open: this.deleteConfirmModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.notify.success($localize`:@@featureServiceTypes-deletedToast:Service provider deleted.`);
        this.serviceTypeToDelete = null;
        this.paging.reload();
      },
    });
  }
}

/** Message of a failed page load (API message when there is one). */
function listErrorMessage(error: unknown): string {
  if (error && typeof error === 'object') {
    const body = (error as { error?: { message?: unknown } }).error;

    if (body && typeof body.message === 'string') return body.message;

    if ('message' in error && typeof (error as { message?: unknown }).message === 'string') {
      return (error as { message: string }).message;
    }
  }

  return $localize`:@@featureServiceTypes-loadFailed:Service providers could not be loaded.`;
}
