import { CommonModule } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
  type WritableSignal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AddonsFacade,
  AddonsService,
  MetersFacade,
  ServiceTypesFacade,
  ServiceTypesService,
  mergeOsImageCatalogs,
  type OsImage,
  type AddonConfigEnvVariableDefinition,
  type AddonConfigSchema,
  type AddonConfigSchemaInput,
  type AddonImplementationType,
  type AddonModuleDetail,
  type AddonResponse,
  type AttachedMeterResponse,
  type BillingIntervalType,
  type ChildAddonLink,
  type CreateAddonDto,
  type MeterResponse,
  type ProviderDetail,
  type CustomerCloudPricingMode,
  type UpdateAddonDto,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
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
  FpcBadgeComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcCollapsibleCardComponent,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcListEditorItemActionsDirective,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  fpcRunBulk,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcItemCardComponent,
  FpcListEditorComponent,
  FpcListEditorItemDirective,
  FpcMoneyPipe,
  FpcMultiSelectComponent,
  type FpcMultiSelectOption,
} from '@forepath/shared/frontend/ui-components';
import { showModal, watchMutationModalClose } from '@forepath/shared/frontend/util-modal-flow';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { catchError, concat, firstValueFrom, forkJoin, map, type Observable, of, switchMap, take, tap } from 'rxjs';

import { BILLING_MULTI_SELECT_LABELS } from '../billing-multi-select';
import { getBillingIntervalLabel, resolveNamedLabel } from '../billing-status-labels';
import { MonacoEditorWrapperComponent } from '../monaco-editor-wrapper/monaco-editor-wrapper.component';
import {
  CatalogCurrencyPricesComponent,
  catalogPriceRows,
  catalogPricesPayload,
  MeterOverridePriceRows,
  type CatalogPriceRow,
} from '../shared/catalog-currency-prices/catalog-currency-prices.component';
import {
  type ChildAddonSelection,
  childAddonSelectionOf,
  childAddonSelectionPayload,
  emptyChildAddonSelection,
  moduleDeclaredChildAddons,
} from '../shared/child-addons-picker/child-addon-selection';
import { ChildAddonsPickerComponent } from '../shared/child-addons-picker/child-addons-picker.component';
import { CurrencySelectComponent } from '../shared/currency-select/currency-select.component';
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
import {
  loadOsImageCatalogsByProvider,
  OsImagePatternsFieldComponent,
  osImagePatternsFromInput,
  osImagePatternsInputError,
  osImagePatternsLabel,
  osImagePatternsToInput,
} from '../shared/os-image-patterns-field/os-image-patterns-field.component';
import { dbPagedList } from '../shared/paged-list-loader';
import { StartRatesFieldsComponent } from '../shared/start-rates-fields/start-rates-fields.component';
import {
  emptyStartRatesForm,
  startRatesForm,
  startRatesPayload,
  type StartRatesForm,
} from '../shared/start-rates-fields/start-rates.util';
import { activeState } from '../shared/table-states';

import {
  addonCustomerCloudFormFields,
  addonCustomerCloudPayload,
  emptyAddonCustomerCloudForm,
  type AddonCustomerCloudForm,
} from './addon-customer-cloud.util';

interface EnvVariableFormRow {
  key: string;
  label: string;
  description: string;
  showInOrderForm: boolean;
  defaultValue: string;
  useRandomDefault: boolean;
  randomDefaultLength: number;
  randomDefaultSpecialChars: boolean;
}

interface AddonForm extends AddonCustomerCloudForm {
  key: string;
  name: string;
  description: string;
  implementationType: AddonImplementationType;
  moduleKey: string;
  scriptTemplate: string;
  deprovisionScriptTemplate: string;
  metricsScriptTemplate: string;
  compatibleProviders: string[];
  /** Free-form "Compatible operating systems" input (empty = every image). */
  compatibleOsImagesText: string;
  basePrice: string;
  /** Currency the base price is entered in (EUR by default). */
  baseCurrency: string;
  priceIntervalType: BillingIntervalType;
  priceIntervalValue: number;
  isActive: boolean;
  environmentVariableRows: EnvVariableFormRow[];
  moduleEnvFields: AddonConfigEnvVariableDefinition[];
  moduleDefaultValues: Record<string, string>;
  /** Explicit base prices in other currencies. */
  prices: CatalogPriceRow[];
  /** Setup fee and first price, per price set. */
  startRates: StartRatesForm;
  /** Admin-managed child addons (module-declared children are not part of it). */
  childAddons: ChildAddonSelection;
  /** Children declared by the loaded addon's module (edit form; read-only). */
  declaredChildAddons: ChildAddonLink[];
  /** Integrated (first-party) add-on: always active, not deletable, implementation type and module key locked. */
  integrated: boolean;
}

const MIN_RANDOM_DEFAULT_LENGTH = 21;

@Component({
  selector: 'framework-billing-addons-page',
  standalone: true,
  imports: [
    FpcMultiSelectComponent,
    FpcMoneyPipe,
    FpcItemCardComponent,
    FpcListEditorComponent,
    FpcListEditorItemDirective,
    CommonModule,
    FormsModule,
    MonacoEditorWrapperComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcCollapsibleCardComponent,
    FpcFormCheckGroupComponent,
    MeterCustomerCloudOverrideComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    FpcConfirmDialogComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcEmptyStateComponent,
    FpcPageHeaderComponent,
    CatalogCurrencyPricesComponent,
    StartRatesFieldsComponent,
    CurrencySelectComponent,
    ChildAddonsPickerComponent,
    OsImagePatternsFieldComponent,
    FpcListEditorItemActionsDirective,
    FpcBadgeComponent,
  ],
  templateUrl: './addons-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './addons-page.component.scss',
})
export class AddonsPageComponent implements OnInit {
  /** Required / inherited meters cannot be detached: no remove action on their rows. */
  readonly meterRemovable = (row: MeterEditorRow): boolean => isMeterDraftRow(row) || !row.required;
  readonly createModalOpen = signal(false);
  readonly editModalOpen = signal(false);
  readonly deleteConfirmModalOpen = signal(false);

  private readonly facade = inject(AddonsFacade);
  private readonly addonsService = inject(AddonsService);
  private readonly metersFacade = inject(MetersFacade);
  private readonly serviceTypesFacade = inject(ServiceTypesFacade);
  private readonly serviceTypesService = inject(ServiceTypesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  /** OS image catalogs of the providers with OS image support (preview of the compatibility input). */
  readonly osImageCatalogs = signal<Record<string, OsImage[]>>({});
  readonly osImageCatalogLoading = signal(false);
  private osImageCatalogRequested = false;

  readonly pageTitle = $localize`:@@featureAddons-title:Add-ons`;
  readonly addAddonAriaLabel = $localize`:@@featureAddons-add:Add add-on`;
  readonly searchPlaceholder = $localize`:@@featureAddons-searchPlaceholder:Search add-ons`;
  readonly baseCurrencyHint = $localize`:@@featureAddons-baseCurrencyHint:The base price is in this currency.`;

  /** Search + page + size → `GET /addons?limit&offset&search` (only the shown page; URL q / p / n). */
  readonly list = dbPagedList((request) => this.addonsService.listAddons(request), { url: '' });
  readonly addons = this.list.rows;
  /** Active catalog addons offered as child addons (full list, loaded when a create / edit modal opens). */
  readonly activeAddons = toSignal(this.facade.getActiveAddons$(), { initialValue: [] as AddonResponse[] });
  /** Registered addon modules (their declared child addons are shown locked in the create form). */
  readonly addonModules = signal<AddonModuleDetail[]>([]);
  readonly providerOptions$ = this.serviceTypesFacade
    .getProviderDetails$()
    .pipe(map((providers) => providers.filter((provider) => provider.supportsAddons === true)));
  readonly activeMeters$ = this.metersFacade.getActiveMeters$();
  private readonly providers = toSignal(this.serviceTypesFacade.getProviderDetails$(), {
    initialValue: [] as ProviderDetail[],
  });
  readonly loadingAny$ = this.facade.getAddonsLoadingAny$();
  readonly creating$ = this.facade.getAddonsCreating$();
  readonly updating$ = this.facade.getAddonsUpdating$();
  readonly deleting$ = this.facade.getAddonsDeleting$();
  readonly error$ = this.facade.getAddonsError$();
  readonly mutationError$ = this.facade.getAddonsMutationError$();
  readonly implementationTypes: AddonImplementationType[] = ['module', 'script'];
  readonly intervalTypes: BillingIntervalType[] = ['hour', 'day', 'month', 'year'];
  readonly minRandomDefaultLength = MIN_RANDOM_DEFAULT_LENGTH;
  readonly scriptEnvHint = $localize`:@@featureAddons-scriptEnvHint:Use {{env.KEY}} placeholders in the script for configured environment variables.`;
  readonly metricsScriptHint = $localize`:@@featureAddons-metricsScriptHint:Optional. Runs over SSH every few minutes and prints JSON: {"charts":[{"key":"requests","title":"Requests","unit":"count","series":[{"key":"total","label":"Total","value":42}]}]}. Units: percent, bytes, bytes_per_second, ops_per_second, packets_per_second, count, load. Shown on the service's Details tab under Monitoring.`;
  readonly deprovisionScriptHint = $localize`:@@featureAddons-deprovisionScriptHint:Leave empty for status-only mid-life removal (no SSH reverse script).`;
  readonly compareProviderId = (left: string, right: string): boolean => left === right;

  readonly columns: FpcTableColumn<AddonResponse>[] = [
    {
      id: 'status',
      label: $localize`:@@featureAddons-colStatus:Status`,
      type: 'state',
      state: (addon) => activeState(addon.isActive),
    },
    {
      id: 'name',
      label: $localize`:@@featureAddons-colName:Add-on`,
      value: (addon) => addon.name,
      required: true,
      priority: 1,
    },
    { id: 'key', label: $localize`:@@featureAddons-colKey:Key`, value: (addon) => addon.key, mono: true, priority: 3 },
    {
      id: 'type',
      label: $localize`:@@featureAddons-colType:Type`,
      value: (addon) =>
        addon.integrated
          ? `${this.implementationTypeLabel(addon.implementationType)} (${this.integratedLabel})`
          : this.implementationTypeLabel(addon.implementationType),
      priority: 2,
    },
    {
      id: 'price',
      label: $localize`:@@featureAddons-colPrice:Price`,
      value: (addon) => this.formatPrice(addon),
      align: 'end',
      priority: 1,
    },
    {
      id: 'providers',
      label: $localize`:@@featureAddons-colProviders:Providers`,
      value: (addon) => this.compatibleProvidersLabel(addon),
      priority: 3,
    },
    {
      id: 'osImages',
      label: $localize`:@@featureAddons-colOsImages:Operating systems`,
      value: (addon) => osImagePatternsLabel(addon.compatibleOsImages),
      priority: 3,
    },
    {
      id: 'config',
      label: $localize`:@@featureAddons-colConfigFields:Config fields`,
      value: (addon) => this.configFieldCount(addon),
      align: 'end',
      priority: 3,
    },
    {
      id: 'meters',
      label: $localize`:@@featureAddons-colMeters:Meters`,
      value: (addon) => this.addonMeterCount(addon),
      align: 'end',
      priority: 3,
    },
  ];

  readonly deleteLabel = DB_DL_DELETE;
  readonly activateLabel = $localize`:@@featureMeters-bulkActivate:Activate`;
  readonly deactivateLabel = $localize`:@@featureMeters-bulkDeactivate:Deactivate`;
  readonly bulkDeleteTitle = $localize`:@@featureAddons-bulkDeleteTitle:Delete add-ons?`;

  readonly selected = signal<readonly string[]>([]);
  readonly confirmBulkDelete = signal(false);
  readonly selectedAddons = computed(() => {
    const ids = new Set(this.selected());

    return this.addons().filter((addon) => ids.has(addon.id));
  });
  /** Selected add-ons the bulk actions may deactivate or delete (integrated add-ons are always kept). */
  readonly selectedRemovableAddons = computed(() => this.selectedAddons().filter((addon) => !addon.integrated));
  readonly bulkDeleteMessage = computed(
    () =>
      $localize`:@@featureAddons-bulkDeleteMessage:${this.selectedRemovableAddons().length}:count: selected add-ons will be deleted. Add-ons that are still booked are reported and left as they are.`,
  );
  readonly integratedLabel = $localize`:@@featureAddons-integrated:integrated`;
  readonly rowMenu = (addon: AddonResponse): FpcMenuItem[] => [
    { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
    ...(addon.integrated
      ? []
      : [{ id: 'delete', label: this.deleteLabel, icon: 'trash', danger: true, dividerBefore: true } as FpcMenuItem]),
    dbCopyIdItem(),
  ];

  createForm = this.defaultForm();
  editForm: AddonForm & { id: string } = { ...this.defaultForm(), id: '' };
  /** Currency prices of the meter overrides being edited (per modal and meter). */
  readonly overridePrices = new MeterOverridePriceRows();
  /** Currency prices of the customer cloud meter overrides being edited (per modal and meter). */
  readonly customerCloudOverridePrices = new MeterOverridePriceRows();
  /** Whether the "Pricing for customer cloud accounts" card is open (per modal). */
  readonly customerCloudPricingExpanded: Record<string, boolean> = {};
  readonly customerCloudPricingOptions: ReadonlyArray<{ value: CustomerCloudPricingMode; label: string }> = [
    { value: 'standard', label: $localize`:@@featureAddons-customerCloudPricingStandard:Standard price` },
    { value: 'custom', label: $localize`:@@featureAddons-customerCloudPricingCustom:Custom price` },
  ];
  addonToDelete: AddonResponse | null = null;
  readonly noMetersAttachedText = $localize`:@@featureAddons-noMetersYet:No meters attached yet.`;
  private readonly envVariableWord = $localize`:@@featureAddons-envVariableItem:Variable`;
  /** Row names of the environment variable editor (screen readers): the key, else "Variable 2". */
  readonly envVariableItemLabel = (row: EnvVariableFormRow, index: number): string =>
    row.key.trim() || `${this.envVariableWord} ${index + 1}`;
  readonly meterItemLabel = (row: MeterEditorRow): string => (isMeterDraftRow(row) ? this.newMeterLabel : row.name);
  readonly newMeterLabel = $localize`:@@featureAddons-newMeterRow:New meter`;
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
  createAttachedMeters: AttachedMeterResponse[] = [];
  /** Working copy of the edited add-on's meters: changes are saved with the modal's Save. */
  editAttachedMeters: AttachedMeterResponse[] = [];
  /** The edited add-on's meters as loaded (the modal's Save sends the difference to the working copy). */
  private editMeterSnapshot: AttachedMeterResponse[] = [];
  addonMeterAttachLoading = false;
  /** The modal's Save is sending the meter changes. */
  addonMeterSaving = false;
  addonMeterAttachError: string | null = null;

  ngOnInit(): void {
    this.metersFacade.loadMeters();
    this.serviceTypesFacade.loadProviderDetails();
    this.loadAddonModules();
    this.registerModalCloseWatchers();
  }

  /** Reloads the shown page with the current search (table toolbar refresh). */
  onRefresh(): void {
    this.list.reload();
  }

  openCreateModal(): void {
    this.createForm = this.defaultForm();
    // The child add-on picker offers every active add-on (the table only holds its page).
    this.facade.loadAddons();
    this.metersFacade.loadMeters();
    this.resetCreateAttachedMeters();
    this.addonMeterAttachError = null;
    this.loadOsImageCatalogs();
    this.openModalWithMonacoLayout(this.createModalOpen);
  }

  openEditModal(addon: AddonResponse): void {
    this.facade.loadAddons();
    this.metersFacade.loadMeters();
    this.loadOsImageCatalogs();
    this.addonsService
      .getAddon(addon.id)
      .pipe(take(1))
      .subscribe((detail) => {
        const envFields = this.parseEnvFields(detail.configSchema);
        const isScript = detail.implementationType === 'script';

        this.editForm = {
          id: detail.id,
          key: detail.key,
          name: detail.name,
          description: detail.description ?? '',
          implementationType: detail.implementationType,
          moduleKey: detail.moduleKey ?? '',
          scriptTemplate: detail.scriptTemplate ?? '',
          deprovisionScriptTemplate: detail.deprovisionScriptTemplate ?? '',
          metricsScriptTemplate: detail.metricsScriptTemplate ?? '',
          compatibleProviders: [...detail.compatibleProviders],
          compatibleOsImagesText: osImagePatternsToInput(detail.compatibleOsImages),
          baseCurrency: this.addonBaseCurrencyOf(detail),
          basePrice:
            (this.addonBaseCurrencyOf(detail) !== DEFAULT_CURRENCY
              ? (detail.baseCurrencyBasePrice ?? detail.basePrice)
              : detail.basePrice) ?? '',
          prices: catalogPriceRows(detail.prices),
          startRates: startRatesForm(detail.startRates, this.addonBaseCurrencyOf(detail)),
          ...addonCustomerCloudFormFields(detail, this.addonBaseCurrencyOf(detail)),
          priceIntervalType: detail.priceIntervalType ?? 'month',
          priceIntervalValue: detail.priceIntervalValue ?? 1,
          isActive: detail.isActive,
          integrated: detail.integrated === true,
          environmentVariableRows: isScript
            ? envFields.map((row) => ({
                key: row.key,
                label: row.label,
                description: row.description ?? '',
                showInOrderForm: row.showInOrderForm,
                defaultValue: row.useRandomDefault ? '' : (detail.defaultValues?.[row.key] ?? ''),
                useRandomDefault: row.useRandomDefault === true,
                randomDefaultLength: row.randomDefaultLength ?? MIN_RANDOM_DEFAULT_LENGTH,
                randomDefaultSpecialChars: row.randomDefaultSpecialChars === true,
              }))
            : [],
          childAddons: childAddonSelectionOf(detail),
          declaredChildAddons: [...(detail.declaredChildAddons ?? [])],
          moduleEnvFields: isScript ? [] : envFields,
          moduleDefaultValues: isScript
            ? {}
            : Object.fromEntries(
                envFields
                  .filter((row) => row.useRandomDefault !== true)
                  .map((row) => [row.key, detail.defaultValues?.[row.key] ?? '']),
              ),
        };
        showModal(this.editModalOpen);
        this.addonMeterAttachError = null;
        this.addonMeterSaving = false;
        // Reopening discards unsaved meter changes: the loaded meters are the new snapshot and working copy.
        this.setEditAttachedMeters(detail.meters ?? []);
        this.loadAddonAttachedMeters(detail.id);
        this.scheduleMonacoLayout();
      });
  }

  /** Active addons selectable as children of the form's addon (the addon itself left out). */
  childAddonCandidates(form: AddonForm & { id?: string }, mode: string): AddonResponse[] {
    const ownId = mode === 'edit' ? form.id : undefined;
    const ownKey = form.key.trim();

    return this.activeAddons().filter((addon) => addon.id !== ownId && (!ownKey || addon.key !== ownKey));
  }

  /**
   * Children declared by the addon's module: from the loaded addon when editing, from the selected module's declared
   * child keys (mapped to active catalog addons) when creating.
   */
  declaredChildAddonsFor(form: AddonForm, mode: string): ChildAddonLink[] {
    if (mode === 'edit') {
      return form.declaredChildAddons;
    }

    const moduleKey = form.implementationType === 'module' ? form.moduleKey.trim() : '';

    if (!moduleKey) {
      return [];
    }

    return moduleDeclaredChildAddons(
      this.addonModules().find((entry) => entry.key === moduleKey),
      this.activeAddons(),
    );
  }

  private loadAddonModules(): void {
    this.addonsService
      .listAddonModules()
      .pipe(
        take(1),
        catchError(() => of([] as AddonModuleDetail[])),
      )
      .subscribe((modules) => this.addonModules.set(modules ?? []));
  }

  attachedMetersFor(mode: string): AttachedMeterResponse[] {
    return mode === 'create' ? this.createAttachedMeters : this.editAttachedMeters;
  }

  private setAttachedMeters(mode: string, meters: AttachedMeterResponse[]): void {
    if (mode === 'create') this.createAttachedMeters = meters;
    else this.editAttachedMeters = meters;
  }

  availableMetersForAddonAttach(meters: MeterResponse[] | null, mode: string): MeterResponse[] {
    const attachedIds = new Set(this.attachedMetersFor(mode).map((item) => item.meterId));

    return (meters ?? []).filter((meter) => !attachedIds.has(meter.id));
  }

  /** Loaded meters of the edited add-on: new snapshot and working copy (unsaved meter changes are dropped). */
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

  loadAddonAttachedMeters(addonId: string): void {
    this.addonMeterAttachLoading = true;
    this.addonMeterAttachError = null;
    this.addonsService
      .listAddonMeters(addonId)
      .pipe(take(1))
      .subscribe({
        next: (meters) => {
          this.setEditAttachedMeters(meters);
          this.addonMeterAttachLoading = false;
        },
        error: (error: unknown) => {
          this.addonMeterAttachError = this.formatMeterHttpError(error, 'Failed to load addon meters');
          this.addonMeterAttachLoading = false;
        },
      });
  }

  /** Stable rows array (the list editor tracks rows by reference). */
  meterRowsFor(mode: string): MeterEditorRow[] {
    const source = this.attachedMetersFor(mode);
    const draft = this.meterDraftOpen[mode] === true;
    const cached = this.meterRowsCache.get(mode);

    if (cached && cached.source === source && cached.draft === draft) return cached.rows;

    const rows: MeterEditorRow[] = draft ? [...source, this.meterDraftRow] : [...source];

    this.meterRowsCache.set(mode, { source, draft, rows });

    return rows;
  }

  /** Header "+": opens the draft row (meter select) at the end of the list. */
  openMeterDraft(mode: string): void {
    this.meterDraftOpen[mode] = true;
  }

  /** Draft row: the picked meter becomes a pending row (saved with the modal's Save); the draft closes. */
  pickDraftMeter(mode: string, meterId: string, meters: readonly MeterResponse[]): void {
    const meter = meters.find((item) => item.id === meterId);

    if (!meter) return;

    this.setAttachedMeters(mode, [...this.attachedMetersFor(mode), toPendingAttachedMeter(meter, null, null)]);
    this.meterDraftOpen[mode] = false;
  }

  /** Trash of a row: discards the draft row or removes the meter from the working copy (required ones stay). */
  removeMeterRow(mode: string, index: number): void {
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

  meterEditValue(mode: string, meter: AttachedMeterResponse, field: 'price' | 'included'): string {
    const edit = this.meterEdits.get(`${mode}:${meter.meterId}`)?.[field];

    if (edit !== undefined) return edit;

    return field === 'price'
      ? this.attachedMeterOverrideInput(meter)
      : this.attachedMeterIncludedUsageOverrideInput(meter);
  }

  /** An override input of a row: kept as typed and applied to the working copy. */
  setMeterEdit(mode: string, meter: AttachedMeterResponse, field: 'price' | 'included', value: string): void {
    const key = `${mode}:${meter.meterId}`;

    this.meterEdits.set(key, { ...this.meterEdits.get(key), [field]: value });

    if (field === 'price') applyMeterUnitPriceOverride(meter, value);
    else applyMeterIncludedUsageOverride(meter, value);
  }

  /** The override's currency prices of a row (working copy). */
  setMeterPrices(mode: string, meter: AttachedMeterResponse, rows: CatalogPriceRow[]): void {
    this.overridePrices.set(mode, meter.meterId, rows);
    applyMeterOverridePrices(meter, rows);
  }

  /** Row pencil: shows / hides the override fields of a meter row. */
  toggleMeterRow(mode: string, meter: AttachedMeterResponse): void {
    this.meterExpansion.toggle(mode, meter.meterId);
  }

  isMeterRowOpen(mode: string, meter: AttachedMeterResponse): boolean {
    return this.meterExpansion.isOpen(mode, meter.meterId);
  }

  /**
   * Modal Save (edit): sends the meter changes (detach, attach, update) and reloads the meters; emits whether all
   * calls succeeded (errors show above the meter list).
   */
  private saveAddonMeterChanges(addonId: string): Observable<boolean> {
    const changes = meterAttachmentChanges(this.editMeterSnapshot, this.editAttachedMeters);

    if (!hasMeterAttachmentChanges(changes)) return of(true);

    this.addonMeterSaving = true;
    this.addonMeterAttachError = null;

    return concat(
      saveMeterAttachments(
        changes,
        {
          attach: (dto) => this.addonsService.attachAddonMeter(addonId, dto),
          update: (meterId, dto) => this.addonsService.updateAddonMeter(addonId, meterId, dto),
          detach: (meterId) => this.addonsService.detachAddonMeter(addonId, meterId),
        },
        this.overridePrices,
        'edit',
        (update) => (this.editMeterSnapshot = update(this.editMeterSnapshot)),
        this.customerCloudOverridePrices,
      ),
      of(true),
    ).pipe(
      tap(() => {
        this.addonMeterSaving = false;
        this.loadAddonAttachedMeters(addonId);
      }),
      catchError((error: unknown) => {
        this.addonMeterAttachError =
          error instanceof MeterAttachmentSaveError
            ? this.formatMeterHttpError(error.error, error.fallback)
            : this.formatMeterHttpError(error, 'Failed to save meters');
        this.addonMeterSaving = false;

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

  addonMeterCount(addon: AddonResponse): number {
    return addon.meters?.length ?? 0;
  }

  private flushPendingCreateAddonMeters(pendingMeters?: AttachedMeterResponse[]): void {
    const pending = pendingMeters ?? [...this.createAttachedMeters];

    if (pending.length === 0) {
      return;
    }

    this.facade
      .getSelectedAddon$()
      .pipe(
        take(1),
        switchMap((addon) => {
          if (!addon) {
            return of(null);
          }

          return forkJoin(
            pending.map((meter) =>
              this.addonsService
                .attachAddonMeter(
                  addon.id,
                  attachMeterPayload(meter, this.overridePrices, 'create', this.customerCloudOverridePrices),
                )
                .pipe(catchError(() => of(null))),
            ),
          );
        }),
        take(1),
      )
      .subscribe(() => this.list.reload());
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

    if (error instanceof Error && error.message.trim()) {
      return error.message.trim();
    }

    return fallback;
  }

  openDeleteConfirm(addon: AddonResponse): void {
    this.addonToDelete = addon;
    showModal(this.deleteConfirmModalOpen);
  }

  onSubmitCreate(): void {
    if (!this.isValid(this.createForm)) return;

    this.facade.createAddon(this.buildCreateDto(this.createForm));
  }

  /** Edit Save: the meter changes first (detach, attach, update), then the add-on itself. */
  onSubmitEdit(): void {
    if (!this.editForm.id || !this.isValid(this.editForm) || this.addonMeterSaving) return;

    const id = this.editForm.id;
    const dto = this.buildUpdateDto(this.editForm);

    this.saveAddonMeterChanges(id)
      .pipe(take(1))
      .subscribe((saved) => {
        if (saved) this.facade.updateAddon(id, dto);
      });
  }

  confirmDelete(): void {
    if (this.addonToDelete) this.facade.deleteAddon(this.addonToDelete.id);
  }

  onRowAction(addon: AddonResponse, action: string): void {
    if (action === 'edit') this.openEditModal(addon);
    else if (action === 'delete') this.openDeleteConfirm(addon);
    else if (action === 'copy-id') fpcCopyText(addon.id);
  }

  /** Bulk Activate / Deactivate: one `updateAddon` per addon whose state changes (same call as Edit). */
  async setActiveSelected(isActive: boolean): Promise<void> {
    // Integrated add-ons are always active: never part of a bulk deactivation.
    const addons = this.selectedAddons().filter(
      (addon) => addon.isActive !== isActive && !(addon.integrated && !isActive),
    );

    if (addons.length === 0) return;

    const result = await fpcRunBulk(addons, (addon) =>
      firstValueFrom(this.addonsService.updateAddon(addon.id, { isActive })),
    );

    this.finishBulk(dbBulkSummary(result, (addon) => addon.name));
  }

  /** Bulk Delete: one `deleteAddon` per addon. */
  async deleteSelected(): Promise<void> {
    const addons = this.selectedRemovableAddons();

    if (addons.length === 0) return;

    const result = await fpcRunBulk(addons, (addon) => firstValueFrom(this.addonsService.deleteAddon(addon.id)));

    this.finishBulk(dbBulkSummary(result, (addon) => addon.name));
  }

  private finishBulk(result: DbBulkResult): void {
    this.notify.result(result);
    this.selected.set([]);
    this.list.reload();
  }

  implementationTypeLabel(type: AddonImplementationType): string {
    return type === 'module' ? $localize`:@@featureAddons-module:Module` : $localize`:@@featureAddons-script:Script`;
  }

  /** Formats the add-on price for the list: in the add-on's base currency (non-EUR add-ons), else in EUR. */
  formatPrice(addon: AddonResponse): string {
    if (!addon.basePrice || !addon.priceIntervalType || !addon.priceIntervalValue) {
      return $localize`:@@featureAddons-free:Free`;
    }

    const base = this.addonBaseCurrencyOf(addon);
    const money =
      base !== DEFAULT_CURRENCY && addon.baseCurrencyBasePrice != null
        ? formatBillingMoney(addon.baseCurrencyBasePrice, base, { unitPrice: true })
        : formatBillingMoney(addon.basePrice, undefined, { unitPrice: true });

    return `${money} / ${getBillingIntervalLabel(addon.priceIntervalValue, addon.priceIntervalType)}`;
  }

  /** Currency the add-on is priced in (EUR unless set otherwise). */
  addonBaseCurrencyOf(addon: AddonResponse): string {
    return normalizeCurrency(addon.baseCurrency ?? '', DEFAULT_CURRENCY);
  }

  /** Base currency of an add-on form. */
  addonBaseCurrency(form: AddonForm): string {
    return normalizeCurrency(form.baseCurrency ?? '', DEFAULT_CURRENCY);
  }

  setAddonBaseCurrency(form: AddonForm, currency: string): void {
    form.baseCurrency = normalizeCurrency(currency, DEFAULT_CURRENCY);
  }

  configFieldCount(addon: AddonResponse): number {
    const schema = addon.configSchema as { environmentVariables?: unknown[] } | undefined;

    return Array.isArray(schema?.environmentVariables) ? schema.environmentVariables.length : 0;
  }

  compatibleProvidersLabel(addon: AddonResponse): string {
    if (!addon.compatibleProviders?.length) {
      return $localize`:@@featureAddons-allProviders:All providers`;
    }

    const providers = this.providers();

    return addon.compatibleProviders
      .map((id) => providers.find((provider) => provider.id === id)?.displayName?.trim() || id)
      .join(', ');
  }

  onImplementationTypeChange(form: AddonForm): void {
    if (form.implementationType === 'module') {
      form.scriptTemplate = '';
      form.deprovisionScriptTemplate = '';
      form.metricsScriptTemplate = '';
      form.environmentVariableRows = [];
    } else {
      form.moduleKey = '';
      form.moduleEnvFields = [];
      form.moduleDefaultValues = {};
    }
  }

  /** The env rows of a form (typed for the list editor: the form template's `form` context is untyped). */
  envVariableRowsOf(form: AddonForm): EnvVariableFormRow[] {
    return form.environmentVariableRows;
  }

  addEnvVariable(form: AddonForm): void {
    form.environmentVariableRows = [
      ...form.environmentVariableRows,
      {
        key: '',
        label: '',
        description: '',
        showInOrderForm: false,
        defaultValue: '',
        useRandomDefault: false,
        randomDefaultLength: MIN_RANDOM_DEFAULT_LENGTH,
        randomDefaultSpecialChars: false,
      },
    ];
  }

  removeEnvVariable(form: AddonForm, index: number): void {
    const list = [...form.environmentVariableRows];

    list.splice(index, 1);
    form.environmentVariableRows = list;
  }

  moveEnvVariable(form: AddonForm, index: number, direction: -1 | 1): void {
    const targetIndex = index + direction;
    const list = [...form.environmentVariableRows];

    if (targetIndex < 0 || targetIndex >= list.length) return;

    [list[index], list[targetIndex]] = [list[targetIndex], list[index]];
    form.environmentVariableRows = list;
  }

  onEnvRandomDefaultChange(row: EnvVariableFormRow, checked: boolean): void {
    row.useRandomDefault = checked;

    if (checked) {
      row.defaultValue = '';
    }
  }

  getModuleDefaultValue(form: AddonForm, key: string): string {
    return form.moduleDefaultValues[key] ?? '';
  }

  setModuleDefaultValue(form: AddonForm, key: string, value: string): void {
    form.moduleDefaultValues = {
      ...form.moduleDefaultValues,
      [key]: value,
    };
  }

  showModuleDefaultsSection(form: AddonForm): boolean {
    return form.implementationType === 'module' && form.moduleEnvFields.length > 0;
  }

  readonly multiSelectSearchLabel = BILLING_MULTI_SELECT_LABELS.search;
  readonly multiSelectEmptyLabel = BILLING_MULTI_SELECT_LABELS.empty;

  addonProviderOptions(providers: ProviderDetail[]): FpcMultiSelectOption[] {
    return providers.map((provider) => ({ value: provider.id, label: this.providerOptionLabel(provider) }));
  }

  onCompatibleProvidersChange(form: AddonForm, selected: string[] | string | null): void {
    const values = Array.isArray(selected) ? selected : selected ? [selected] : [];

    form.compatibleProviders = [...new Set(values.map((value) => String(value).trim()).filter(Boolean))];
  }

  /** Known images for the preview: catalogs of the compatible providers (all image providers when empty). */
  osImageCatalogFor(form: AddonForm): OsImage[] {
    const catalogs = this.osImageCatalogs();
    const providerIds = form.compatibleProviders.length
      ? form.compatibleProviders.filter((id) => id in catalogs)
      : Object.keys(catalogs);

    return mergeOsImageCatalogs(providerIds.map((id) => catalogs[id] ?? []));
  }

  /** Loads the catalogs of all providers with OS image support once. */
  private loadOsImageCatalogs(): void {
    if (this.osImageCatalogRequested) {
      return;
    }

    this.osImageCatalogRequested = true;
    this.osImageCatalogLoading.set(true);
    this.serviceTypesService
      .getProviderDetails()
      .pipe(
        switchMap((providers) =>
          loadOsImageCatalogsByProvider(
            this.serviceTypesService,
            providers.filter((provider) => provider.supportsOsImageSelection === true).map((provider) => provider.id),
          ),
        ),
        catchError(() => of({} as Record<string, OsImage[]>)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((catalogs) => {
        this.osImageCatalogs.set(catalogs);
        this.osImageCatalogLoading.set(false);
      });
  }

  providerOptionLabel(provider: ProviderDetail): string {
    return resolveNamedLabel(provider.displayName);
  }

  private isValid(form: AddonForm): boolean {
    const implementationValue =
      form.implementationType === 'module' ? form.moduleKey.trim() : form.scriptTemplate.trim();

    return Boolean(
      form.key.trim() &&
        form.name.trim() &&
        implementationValue &&
        osImagePatternsInputError(form.compatibleOsImagesText) === null,
    );
  }

  private buildCreateDto(form: AddonForm, mode: 'create' | 'edit' = 'create'): CreateAddonDto {
    const price = form.basePrice.trim();
    const childAddons = childAddonSelectionPayload(form.childAddons, this.declaredChildAddonsFor(form, mode));
    const dto: CreateAddonDto = {
      key: form.key.trim(),
      name: form.name.trim(),
      description: form.description.trim() || undefined,
      implementationType: form.implementationType,
      moduleKey: form.implementationType === 'module' ? form.moduleKey.trim() : undefined,
      scriptTemplate: form.implementationType === 'script' ? form.scriptTemplate.trim() : undefined,
      deprovisionScriptTemplate:
        form.implementationType === 'script' ? form.deprovisionScriptTemplate.trim() : undefined,
      metricsScriptTemplate: form.implementationType === 'script' ? form.metricsScriptTemplate.trim() : undefined,
      compatibleProviders: [...form.compatibleProviders],
      compatibleOsImages: osImagePatternsFromInput(form.compatibleOsImagesText),
      basePrice: price || undefined,
      baseCurrency: this.addonBaseCurrency(form),
      priceIntervalType: price ? form.priceIntervalType : undefined,
      priceIntervalValue: price ? Math.max(1, Number(form.priceIntervalValue) || 1) : undefined,
      childAddonIds: childAddons.childAddonIds,
      mandatoryChildAddonIds: childAddons.mandatoryChildAddonIds,
      isActive: form.isActive,
      prices: catalogPricesPayload(form.prices, this.addonBaseCurrency(form)),
      ...addonCustomerCloudPayload(form, this.addonBaseCurrency(form)),
      startRates: startRatesPayload(form.startRates, this.addonBaseCurrency(form), {
        recurring: true,
        customPricing: form.customerCloudPricingMode === 'custom',
      }),
    };

    this.applyConfigPayload(dto, form);

    return dto;
  }

  private buildUpdateDto(form: AddonForm): UpdateAddonDto {
    const createDto = this.buildCreateDto(form, 'edit');

    return {
      name: createDto.name,
      description: createDto.description,
      scriptTemplate: createDto.scriptTemplate ?? null,
      deprovisionScriptTemplate: createDto.deprovisionScriptTemplate ?? null,
      metricsScriptTemplate: createDto.metricsScriptTemplate ?? null,
      configSchema: createDto.configSchema,
      defaultValues: createDto.defaultValues,
      compatibleProviders: createDto.compatibleProviders,
      compatibleOsImages: createDto.compatibleOsImages,
      basePrice: createDto.basePrice ?? null,
      baseCurrency: createDto.baseCurrency,
      priceIntervalType: createDto.priceIntervalType ?? null,
      priceIntervalValue: createDto.priceIntervalValue ?? null,
      childAddonIds: createDto.childAddonIds,
      mandatoryChildAddonIds: createDto.mandatoryChildAddonIds,
      // Integrated add-ons keep their identity and stay active (enforced by the API as well).
      ...(form.integrated
        ? {}
        : {
            implementationType: createDto.implementationType,
            moduleKey: createDto.moduleKey ?? null,
            isActive: createDto.isActive,
          }),
      prices: createDto.prices,
      customerCloudPricingMode: createDto.customerCloudPricingMode,
      customerCloudBasePrice: createDto.customerCloudBasePrice,
      customerCloudPrices: createDto.customerCloudPrices,
      startRates: createDto.startRates,
    };
  }

  private applyConfigPayload(dto: CreateAddonDto, form: AddonForm): void {
    if (form.implementationType === 'script') {
      const { environmentVariables, defaultValues } = this.buildEnvPayload(form.environmentVariableRows);
      const configSchema: AddonConfigSchemaInput = { environmentVariables };

      dto.configSchema = configSchema;
      dto.defaultValues = defaultValues;

      return;
    }

    if (!this.showModuleDefaultsSection(form)) {
      return;
    }

    const defaultValues: Record<string, string> = {};

    for (const field of form.moduleEnvFields) {
      if (field.useRandomDefault) {
        continue;
      }

      const value = (form.moduleDefaultValues[field.key] ?? '').trim();

      if (value) {
        defaultValues[field.key] = value;
      }
    }

    dto.defaultValues = defaultValues;
  }

  private buildEnvPayload(rows: EnvVariableFormRow[]): {
    environmentVariables: AddonConfigSchemaInput['environmentVariables'];
    defaultValues: Record<string, string>;
  } {
    const environmentVariables: AddonConfigSchemaInput['environmentVariables'] = [];
    const defaultValues: Record<string, string> = {};

    for (const row of rows) {
      const key = row.key?.trim() ?? '';
      const label = row.label?.trim() ?? '';

      if (!key || !label) {
        continue;
      }

      environmentVariables.push({
        key,
        label,
        description: row.description?.trim() || undefined,
        showInOrderForm: row.showInOrderForm === true,
        ...(row.useRandomDefault
          ? {
              useRandomDefault: true,
              randomDefaultLength: Math.max(
                MIN_RANDOM_DEFAULT_LENGTH,
                Number(row.randomDefaultLength) || MIN_RANDOM_DEFAULT_LENGTH,
              ),
              randomDefaultSpecialChars: row.randomDefaultSpecialChars === true,
            }
          : {}),
      });

      if (!row.useRandomDefault) {
        const defaultValue = row.defaultValue?.trim();

        if (defaultValue) {
          defaultValues[key] = defaultValue;
        }
      }
    }

    return { environmentVariables, defaultValues };
  }

  private parseEnvFields(schema: AddonResponse['configSchema']): AddonConfigEnvVariableDefinition[] {
    if (!schema || typeof schema !== 'object') {
      return [];
    }

    const raw = (schema as AddonConfigSchema).environmentVariables;

    return Array.isArray(raw) ? raw : [];
  }

  private defaultForm(): AddonForm {
    return {
      key: '',
      name: '',
      description: '',
      implementationType: 'module',
      moduleKey: '',
      scriptTemplate: '',
      deprovisionScriptTemplate: '',
      metricsScriptTemplate: '',
      compatibleProviders: [],
      compatibleOsImagesText: '',
      basePrice: '',
      baseCurrency: DEFAULT_CURRENCY,
      prices: [],
      startRates: emptyStartRatesForm(),
      priceIntervalType: 'month',
      priceIntervalValue: 1,
      isActive: true,
      environmentVariableRows: [],
      moduleEnvFields: [],
      moduleDefaultValues: {},
      childAddons: emptyChildAddonSelection(),
      declaredChildAddons: [],
      integrated: false,
      ...emptyAddonCustomerCloudForm(),
    };
  }

  private openModalWithMonacoLayout(open: WritableSignal<boolean>): void {
    showModal(open);
    this.scheduleMonacoLayout();
  }

  private scheduleMonacoLayout(): void {
    setTimeout(() => window.dispatchEvent(new Event('resize')), 200);
  }

  private registerModalCloseWatchers(): void {
    // The add-on modals show no inline store error: failed saves / deletes become error toasts (the modal stays open).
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
        this.notify.success($localize`:@@featureAddons-createdToast:Add-on created.`);
        const pendingMeters = [...this.createAttachedMeters];

        this.createForm = this.defaultForm();
        this.createAttachedMeters = [];
        this.meterDraftOpen['create'] = false;
        this.addonMeterAttachError = null;
        this.list.reload();
        this.flushPendingCreateAddonMeters(pendingMeters);
      },
    });
    watchMutationModalClose({
      loading$: this.updating$,
      error$: this.mutationError$,
      open: this.editModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.notify.success($localize`:@@featureAddons-savedToast:Add-on saved.`);
        this.editForm = { ...this.defaultForm(), id: '' };
        this.setEditAttachedMeters([]);
        this.addonMeterAttachError = null;
        this.list.reload();
      },
    });
    watchMutationModalClose({
      loading$: this.deleting$,
      error$: this.mutationError$,
      open: this.deleteConfirmModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.notify.success($localize`:@@featureAddons-deletedToast:Add-on deleted.`);
        this.addonToDelete = null;
        this.list.reload();
      },
    });
  }
}
