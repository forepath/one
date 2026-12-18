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
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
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
  type UpdateAddonDto,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcButtonComponent,
  FpcEmptyStateComponent,
  FpcFormCheckComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcFormSwitchComponent,
  FpcModalComponent,
  FpcModalFooterDirective,
  FpcPageHeaderComponent,
  fpcRunBulk,
  type FpcMenuItem,
  type FpcTableColumn,
  FpcItemCardComponent,
  FpcMoneyPipe,
  FpcMultiSelectComponent,
  type FpcMultiSelectOption,
  FpcFormTextDirective,
} from '@forepath/shared/frontend/ui-components';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import {
  catchError,
  debounceTime,
  distinctUntilChanged,
  firstValueFrom,
  forkJoin,
  map,
  of,
  skip,
  switchMap,
  take,
} from 'rxjs';

import { formatBillingMoney } from '../billing-format';
import { showBillingModal, watchBillingMutationModalClose } from '../billing-modal';
import { BILLING_MULTI_SELECT_LABELS } from '../billing-multi-select';
import { getBillingIntervalLabel, resolveNamedLabel } from '../billing-status-labels';
import { MonacoEditorWrapperComponent } from '../monaco-editor-wrapper/monaco-editor-wrapper.component';
import { optionalNumberInputValue } from '../optional-number-input.util';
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
import { DB_DL_DELETE, dbBulkSummary, dbCopyIdItem, type DbBulkResult, DB_DL_EDIT } from '../shared/data-list';
import {
  loadOsImageCatalogsByProvider,
  OsImagePatternsFieldComponent,
  osImagePatternsFromInput,
  osImagePatternsInputError,
  osImagePatternsLabel,
  osImagePatternsToInput,
} from '../shared/os-image-patterns-field/os-image-patterns-field.component';
import { activeState } from '../shared/table-states';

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

interface AddonForm {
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
    FpcFormTextDirective,
    FpcMultiSelectComponent,
    FpcMoneyPipe,
    FpcItemCardComponent,
    CommonModule,
    FormsModule,
    MonacoEditorWrapperComponent,
    FpcAlertComponent,
    FpcButtonComponent,
    FpcDataTableComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    FpcConfirmDialogComponent,
    FpcFormSwitchComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcEmptyStateComponent,
    FpcPageHeaderComponent,
    CatalogCurrencyPricesComponent,
    CurrencySelectComponent,
    ChildAddonsPickerComponent,
    OsImagePatternsFieldComponent,
  ],
  templateUrl: './addons-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './addons-page.component.scss',
})
export class AddonsPageComponent implements OnInit {
  readonly createModalOpen = signal(false);
  readonly editModalOpen = signal(false);
  readonly deleteConfirmModalOpen = signal(false);

  private readonly facade = inject(AddonsFacade);
  private readonly addonsService = inject(AddonsService);
  private readonly metersFacade = inject(MetersFacade);
  private readonly serviceTypesFacade = inject(ServiceTypesFacade);
  private readonly serviceTypesService = inject(ServiceTypesService);
  private readonly destroyRef = inject(DestroyRef);

  /** OS image catalogs of the providers with OS image support (preview of the compatibility input). */
  readonly osImageCatalogs = signal<Record<string, OsImage[]>>({});
  readonly osImageCatalogLoading = signal(false);
  private osImageCatalogRequested = false;

  readonly pageTitle = $localize`:@@featureAddons-title:Add-ons`;
  readonly addAddonAriaLabel = $localize`:@@featureAddons-add:Add add-on`;
  readonly searchPlaceholder = $localize`:@@featureAddons-searchPlaceholder:Search add-ons`;
  readonly baseCurrencyHint = $localize`:@@featureAddons-baseCurrencyHint:The base price is in this currency.`;

  readonly searchQuery = signal('');
  readonly searchQuery$ = toObservable(this.searchQuery);
  readonly addons = toSignal(this.facade.getAddons$(), { initialValue: [] as AddonResponse[] });
  /** Active catalog addons offered as child addons. */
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
  readonly loading$ = this.facade.getAddonsLoading$();
  readonly loadingAny$ = this.facade.getAddonsLoadingAny$();
  readonly creating$ = this.facade.getAddonsCreating$();
  readonly updating$ = this.facade.getAddonsUpdating$();
  readonly deleting$ = this.facade.getAddonsDeleting$();
  readonly error$ = this.facade.getAddonsError$();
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
  readonly bulkResult = signal<DbBulkResult | null>(null);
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
  addonToDelete: AddonResponse | null = null;
  createAttachedMeters: AttachedMeterResponse[] = [];
  editAttachedMeters: AttachedMeterResponse[] = [];
  createAddonMeterAttachMeterId = '';
  createAddonMeterAttachUnitPrice: string | number | null = '';
  createAddonMeterAttachIncludedUsage: string | number | null = '';
  editAddonMeterAttachMeterId = '';
  editAddonMeterAttachUnitPrice: string | number | null = '';
  editAddonMeterAttachIncludedUsage: string | number | null = '';
  addonMeterAttachLoading = false;
  addonMeterAttachError: string | null = null;

  ngOnInit(): void {
    this.searchQuery$
      .pipe(skip(1), debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((search) => {
        this.facade.loadAddons({ search: search.trim() || undefined });
      });

    this.facade.loadAddons();
    this.metersFacade.loadMeters();
    this.serviceTypesFacade.loadProviderDetails();
    this.loadAddonModules();
    this.registerModalCloseWatchers();
  }

  /** Reloads the add-ons with the current search (table toolbar refresh). */
  onRefresh(): void {
    this.facade.loadAddons({ search: this.searchQuery().trim() || undefined });
  }

  openCreateModal(): void {
    this.createForm = this.defaultForm();
    this.metersFacade.loadMeters();
    this.createAttachedMeters = [];
    this.overridePrices.reset('create');
    this.resetAddonMeterAttachForm('create');
    this.addonMeterAttachError = null;
    this.loadOsImageCatalogs();
    this.openModalWithMonacoLayout(this.createModalOpen);
  }

  openEditModal(addon: AddonResponse): void {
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
        showBillingModal(this.editModalOpen);
        this.resetAddonMeterAttachForm('edit');
        this.addonMeterAttachError = null;
        this.editAttachedMeters = detail.meters ?? [];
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

  availableMetersForAddonAttach(meters: MeterResponse[] | null, mode: string): MeterResponse[] {
    const attachedIds = new Set(this.attachedMetersFor(mode).map((item) => item.meterId));

    return (meters ?? []).filter((meter) => !attachedIds.has(meter.id));
  }

  loadAddonAttachedMeters(addonId: string): void {
    this.addonMeterAttachLoading = true;
    this.addonMeterAttachError = null;
    this.addonsService
      .listAddonMeters(addonId)
      .pipe(take(1))
      .subscribe({
        next: (meters) => {
          this.editAttachedMeters = meters;
          this.overridePrices.reset('edit');
          this.addonMeterAttachLoading = false;
        },
        error: (error: unknown) => {
          this.addonMeterAttachError = this.formatMeterHttpError(error, 'Failed to load addon meters');
          this.addonMeterAttachLoading = false;
        },
      });
  }

  resetAddonMeterAttachForm(mode: string): void {
    if (mode === 'create') {
      this.createAddonMeterAttachMeterId = '';
      this.createAddonMeterAttachUnitPrice = '';
      this.createAddonMeterAttachIncludedUsage = '';

      return;
    }

    this.editAddonMeterAttachMeterId = '';
    this.editAddonMeterAttachUnitPrice = '';
    this.editAddonMeterAttachIncludedUsage = '';
  }

  attachAddonMeter(mode: string): void {
    const meterId = mode === 'create' ? this.createAddonMeterAttachMeterId : this.editAddonMeterAttachMeterId;
    const unitPriceRaw = optionalNumberInputValue(
      mode === 'create' ? this.createAddonMeterAttachUnitPrice : this.editAddonMeterAttachUnitPrice,
    );
    const includedUsageRaw = optionalNumberInputValue(
      mode === 'create' ? this.createAddonMeterAttachIncludedUsage : this.editAddonMeterAttachIncludedUsage,
    );

    if (!meterId) return;

    if (mode === 'create') {
      this.addonMeterAttachError = null;
      this.activeMeters$.pipe(take(1)).subscribe((meters) => {
        const meter = meters.find((item) => item.id === meterId);

        if (!meter) {
          this.addonMeterAttachError = 'Selected meter is not available';

          return;
        }

        const override = unitPriceRaw ? Number(unitPriceRaw) : null;
        const includedOverride = includedUsageRaw ? Number(includedUsageRaw) : null;

        this.createAttachedMeters = [
          ...this.createAttachedMeters,
          this.toPendingAttachedMeter(
            meter,
            Number.isFinite(override as number) ? override : null,
            Number.isFinite(includedOverride as number) ? includedOverride : null,
          ),
        ];
        this.resetAddonMeterAttachForm('create');
      });

      return;
    }

    if (!this.editForm.id) return;

    this.addonMeterAttachLoading = true;
    this.addonMeterAttachError = null;
    this.addonsService
      .attachAddonMeter(this.editForm.id, {
        meterId,
        unitPriceNet: unitPriceRaw ? Number(unitPriceRaw) : undefined,
        includedUsage: includedUsageRaw ? Number(includedUsageRaw) : undefined,
      })
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.resetAddonMeterAttachForm('edit');
          this.loadAddonAttachedMeters(this.editForm.id);
          this.facade.loadAddons();
        },
        error: (error: unknown) => {
          this.addonMeterAttachError = this.formatMeterHttpError(error, 'Failed to attach meter');
          this.addonMeterAttachLoading = false;
        },
      });
  }

  updateAttachedAddonMeter(
    mode: string,
    meter: AttachedMeterResponse,
    unitPriceInput: string,
    includedUsageInput: string,
  ): void {
    const trimmed = unitPriceInput.trim();
    const override = trimmed ? Number(trimmed) : null;
    const includedTrimmed = includedUsageInput.trim();
    const includedOverride = includedTrimmed ? Number(includedTrimmed) : null;

    if (mode === 'create') {
      this.createAttachedMeters = this.createAttachedMeters.map((item) =>
        item.meterId === meter.meterId
          ? {
              ...item,
              unitPriceNetOverride: Number.isFinite(override as number) ? override : null,
              effectiveUnitPriceNet:
                Number.isFinite(override as number) && override != null ? override : item.defaultUnitPriceNet,
              includedUsageOverride: Number.isFinite(includedOverride as number) ? includedOverride : null,
              effectiveIncludedUsage:
                Number.isFinite(includedOverride as number) && includedOverride != null
                  ? includedOverride
                  : item.defaultIncludedUsage,
              prices: this.overridePrices.payload('create', item.meterId, override != null) ?? item.prices,
            }
          : item,
      );

      return;
    }

    if (!this.editForm.id) return;

    this.addonMeterAttachLoading = true;
    this.addonMeterAttachError = null;
    this.addonsService
      .updateAddonMeter(this.editForm.id, meter.meterId, {
        unitPriceNet: trimmed ? Number(trimmed) : null,
        includedUsage: includedTrimmed ? Number(includedTrimmed) : null,
        prices: this.overridePrices.payload('edit', meter.meterId, Boolean(trimmed)),
      })
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.loadAddonAttachedMeters(this.editForm.id);
          this.facade.loadAddons();
        },
        error: (error: unknown) => {
          this.addonMeterAttachError = this.formatMeterHttpError(error, 'Failed to update meter price');
          this.addonMeterAttachLoading = false;
        },
      });
  }

  detachAddonMeter(mode: string, meterId: string): void {
    if (mode === 'create') {
      this.createAttachedMeters = this.createAttachedMeters.filter((item) => item.meterId !== meterId);

      return;
    }

    if (!this.editForm.id) return;

    this.addonMeterAttachLoading = true;
    this.addonMeterAttachError = null;
    this.addonsService
      .detachAddonMeter(this.editForm.id, meterId)
      .pipe(take(1))
      .subscribe({
        next: () => {
          this.loadAddonAttachedMeters(this.editForm.id);
          this.facade.loadAddons();
        },
        error: (error: unknown) => {
          this.addonMeterAttachError = this.formatMeterHttpError(error, 'Failed to detach meter');
          this.addonMeterAttachLoading = false;
        },
      });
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

  private toPendingAttachedMeter(
    meter: MeterResponse,
    unitPriceNetOverride: number | null,
    includedUsageOverride: number | null,
  ): AttachedMeterResponse {
    return {
      meterId: meter.id,
      key: meter.key,
      name: meter.name,
      description: meter.description ?? null,
      unitLabel: meter.unitLabel ?? null,
      aggregator: meter.aggregator,
      defaultUnitPriceNet: meter.defaultUnitPriceNet,
      unitPriceNetOverride,
      effectiveUnitPriceNet: unitPriceNetOverride != null ? unitPriceNetOverride : meter.defaultUnitPriceNet,
      defaultIncludedUsage: meter.defaultIncludedUsage ?? 0,
      includedUsageOverride,
      effectiveIncludedUsage: includedUsageOverride != null ? includedUsageOverride : (meter.defaultIncludedUsage ?? 0),
      isActive: meter.isActive,
      source: 'manual',
      required: false,
    };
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
                .attachAddonMeter(addon.id, {
                  meterId: meter.meterId,
                  unitPriceNet: meter.unitPriceNetOverride ?? undefined,
                  includedUsage: meter.includedUsageOverride ?? undefined,
                  prices:
                    meter.unitPriceNetOverride != null
                      ? (this.overridePrices.payload('create', meter.meterId, true) ?? meter.prices)
                      : undefined,
                })
                .pipe(catchError(() => of(null))),
            ),
          );
        }),
        take(1),
      )
      .subscribe(() => this.facade.loadAddons());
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
    showBillingModal(this.deleteConfirmModalOpen);
  }

  onSubmitCreate(): void {
    if (!this.isValid(this.createForm)) return;

    this.facade.createAddon(this.buildCreateDto(this.createForm));
  }

  onSubmitEdit(): void {
    if (!this.editForm.id || !this.isValid(this.editForm)) return;

    this.facade.updateAddon(this.editForm.id, this.buildUpdateDto(this.editForm));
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
    this.bulkResult.set(result);
    this.selected.set([]);
    this.facade.loadAddons({ search: this.searchQuery().trim() || undefined });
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
  readonly multiSelectRemoveLabel = BILLING_MULTI_SELECT_LABELS.remove;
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
      priceIntervalType: 'month',
      priceIntervalValue: 1,
      isActive: true,
      environmentVariableRows: [],
      moduleEnvFields: [],
      moduleDefaultValues: {},
      childAddons: emptyChildAddonSelection(),
      declaredChildAddons: [],
      integrated: false,
    };
  }

  private openModalWithMonacoLayout(open: WritableSignal<boolean>): void {
    showBillingModal(open);
    this.scheduleMonacoLayout();
  }

  private scheduleMonacoLayout(): void {
    setTimeout(() => window.dispatchEvent(new Event('resize')), 200);
  }

  private registerModalCloseWatchers(): void {
    watchBillingMutationModalClose({
      loading$: this.creating$,
      error$: this.error$,
      open: this.createModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        const pendingMeters = [...this.createAttachedMeters];

        this.createForm = this.defaultForm();
        this.createAttachedMeters = [];
        this.resetAddonMeterAttachForm('create');
        this.addonMeterAttachError = null;
        this.flushPendingCreateAddonMeters(pendingMeters);
      },
    });
    watchBillingMutationModalClose({
      loading$: this.updating$,
      error$: this.error$,
      open: this.editModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.editForm = { ...this.defaultForm(), id: '' };
        this.editAttachedMeters = [];
        this.resetAddonMeterAttachForm('edit');
        this.addonMeterAttachError = null;
      },
    });
    watchBillingMutationModalClose({
      loading$: this.deleting$,
      error$: this.error$,
      open: this.deleteConfirmModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.addonToDelete = null;
      },
    });
  }
}
