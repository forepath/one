import { CommonModule } from '@angular/common';
import { Component, computed, DestroyRef, inject, OnInit, signal, ChangeDetectionStrategy } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  ServicePlansFacade,
  ServiceTypesFacade,
  ServiceTypesService,
  ScriptsFacade,
  AddonsFacade,
  AdminBillingService,
  MetersFacade,
  ServicePlansService,
  NO_PROVISIONING_OPTION_KEY,
  buildProvisioningOptionsFromKeys,
  canonicalizeIntegratedProvisioningService,
  collectPlanProductEnvFields,
  formatServerTypeOption,
  formatServerTypeIdLabel,
  normalizeAllowedServerTypeIds,
  normalizeAllowedProviders,
  getNestedSchemaProperty,
  getObjectSchemaPropertyKeys,
  getProductProviderConfigKeys,
  getSchemaPropertyType,
  getServerProviderConfigKeys,
  humanizeConfigFieldKey,
  isObjectSchemaProperty,
  isSensitiveConfigFieldKey,
  planProvisioningOptionKeysFromDefaults,
  computeLineTotalsFromRate,
  rateForTaxCategory,
  type PlanProductEnvField,
  type BillingIntervalType,
  type AddonResponse,
  type AttachedMeterResponse,
  type ChildAddonLink,
  type ScriptResponse,
  type CreateServicePlanDto,
  type CustomerCloudAccountMode,
  type CustomerCloudPricingMode,
  type MeterResponse,
  type ProviderDetail,
  type ProviderLocation,
  type ServerType,
  type OrderHandling,
  type ServicePlanArticleMode,
  type ServicePlanOrderingHighlight,
  type ServicePlanResponse,
  type StartRatesInput,
  type ServiceTypeResponse,
  type TaxCategory,
  type TaxPreviewRates,
  type UpdateServicePlanDto,
  type EffectiveDocumentTerms,
  isNoneServiceTypeId,
  AdminDnsZonesService,
  type DnsPlanZoneOffer,
  normalizeAllowedOsImages,
  normalizeOsImageByProvider,
  OS_IMAGE_BY_PROVIDER_KEY,
  OS_IMAGE_CONFIG_KEY,
  isValidOsImageId,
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
  FpcButtonComponent,
  FpcConfirmDialogComponent,
  fpcCopyText,
  FpcDataTableComponent,
  FpcEmptyStateComponent,
  FpcCheckPickerComponent,
  FpcCheckPickerMemo,
  FpcCheckPickerRowDirective,
  type FpcCheckPickerItem,
  FpcFormCheckComponent,
  FpcFormCheckGroupComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcInputGroupComponent,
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
import { optionalNumberInput, requiredNumberInput } from '@forepath/shared/frontend/util-number-input';
import {
  formatProvisioningLocationLabel,
  providerLocationCatalogFromList,
  type ProviderLocationCatalog,
} from '@forepath/shared/frontend/util-provisioning-geography';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import {
  combineLatest,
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
import {
  getBillingIntervalLabel,
  getBillingIntervalTypeLabel,
  getProviderDisplayName,
  getUnavailableLabel,
} from '../billing-status-labels';
import { DNS_LABEL_MODE_OPTIONS, dnsLabelModeLabels } from '../dns-zones-page/dns-label-modes';
import { DocumentTermsFieldsComponent } from '../document-terms/document-terms-fields/document-terms-fields.component';
import {
  documentTermsFormFromTerms,
  documentTermsFormToInput,
  emptyDocumentTermsForm,
  isDocumentTermsFormValid,
  type DocumentTermsFormModel,
} from '../document-terms/document-terms.util';
import { DOMAIN_TLDS_CONFIG_KEY, isDomainServiceType } from '../domain-plan.util';
import { InventoryArticleImagesComponent } from '../inventory/inventory-article-images/inventory-article-images.component';
import { InventoryArticleSelectComponent } from '../inventory/inventory-article-select/inventory-article-select.component';
import {
  CatalogCurrencyPricesComponent,
  catalogPriceRows,
  catalogPricesPayload,
  MeterOverridePriceRows,
  type CatalogPriceRow,
} from '../shared/catalog-currency-prices/catalog-currency-prices.component';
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
import { dbServerPaging, type DbPageQuery } from '../shared/server-paging';
import { StartRatesFieldsComponent } from '../shared/start-rates-fields/start-rates-fields.component';
import {
  emptyStartRatesForm,
  startRatesForm,
  startRatesPayload,
  type StartRatesForm,
} from '../shared/start-rates-fields/start-rates.util';
import { activeState } from '../shared/table-states';
import { getOrderHandlingLabel, getPlanArticleModeLabel } from '../shop/shop-labels';

import {
  childAddonClosure,
  childAddonLinksOf,
  computePlanAddonLocks,
  provisioningOptionChildLinks,
  type PlanAddonLockSource,
  type PlanAddonLocks,
  type PlanChildAddonSources,
} from './plan-addon-children.util';
import {
  buildCustomerCloudPlanPayload,
  customerCloudPlanFormFields,
  planCustomerCloudModeLabel,
  planCustomerDnsModeLabel,
} from './plan-customer-cloud.util';
import { PlanDnsZoneOffers } from './plan-dns-zone-offers';
import {
  planAllowedOsImageOptions,
  planDefaultOsImageOptions,
  planOptionOsImageCompatibility,
  PlanOsImageCatalogs,
  type PlanOptionOsImageCompatibility,
  type PlanOsImageOption,
} from './plan-os-images';
import { PlanPricesDialogComponent } from './plan-prices-dialog/plan-prices-dialog.component';
import {
  areServicePlanInventoryArticleRowsValid,
  isDuplicateServicePlanInventoryArticle,
  SERVICE_PLAN_ARTICLE_MODES,
  SERVICE_PLAN_INVENTORY_ARTICLES_MAX,
  servicePlanInventoryArticleRowsFromPlan,
  servicePlanInventoryArticlesForSubmit,
  type ServicePlanInventoryArticleRow,
} from './service-plan-inventory-articles.util';

/** Schema property: type, description, and optional enum for pre-defined values. */
interface ConfigSchemaProperty {
  type?: string;
  description?: string;
  default?: string | number | boolean;
  enum?: (string | number)[];
  visible?: boolean;
  scope?: 'server' | 'product' | 'internal';
  properties?: Record<string, ConfigSchemaProperty>;
}
/** Schema properties object: key -> property definition. */
type ConfigSchemaProperties = Record<string, ConfigSchemaProperty>;

interface ServerTypeProviderGroup {
  providerId: string;
  label: string;
  types: ServerType[];
}

@Component({
  selector: 'framework-billing-service-plans-page',
  standalone: true,
  imports: [
    FpcCollapsibleCardComponent,
    FpcCheckPickerComponent,
    FpcCheckPickerRowDirective,
    CatalogCurrencyPricesComponent,
    StartRatesFieldsComponent,
    InventoryArticleImagesComponent,
    CurrencySelectComponent,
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
    FpcConfirmDialogComponent,
    FpcDataTableComponent,
    FpcEmptyStateComponent,
    FpcFormCheckComponent,
    FpcFormCheckGroupComponent,
    FpcFormControlComponent,
    MeterCustomerCloudOverrideComponent,
    FpcFormFieldComponent,
    FpcInputGroupComponent,
    FpcModalComponent,
    FpcModalFooterDirective,
    FpcPageHeaderComponent,
    DocumentTermsFieldsComponent,
    InventoryArticleSelectComponent,
    PlanPricesDialogComponent,
  ],
  templateUrl: './service-plans-page.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './service-plans-page.component.scss',
})
export class ServicePlansPageComponent implements OnInit {
  /** Required / inherited meters cannot be detached: no remove action on their rows. */
  readonly meterRemovable = (row: MeterEditorRow): boolean =>
    isMeterDraftRow(row) || (row.inherited !== true && row.required !== true);
  readonly createModalOpen = signal(false);
  readonly editModalOpen = signal(false);
  readonly deleteConfirmModalOpen = signal(false);

  readonly pricesOpen = signal(false);
  readonly pricesPlan = signal<ServicePlanResponse | null>(null);

  readonly pageTitle = $localize`:@@featureServicePlans-title:Service plans`;
  readonly priceChangesLabel = $localize`:@@featureServicePlans-pricesChangesAction:Review the next price recalculation`;
  readonly providerPricesLabel = $localize`:@@featureServicePlans-pricesAction:Provider prices`;
  readonly baseCurrencyHint = $localize`:@@featureServicePlans-baseCurrencyHint:Base price and fixed margin are in this currency.`;
  readonly providerPricedCurrencyHint = $localize`:@@featureServicePlans-baseCurrencyProviderPriced:Plans priced by the provider stay in EUR.`;
  readonly addServicePlanAriaLabel = $localize`:@@featureServicePlans-add:Add service plan`;
  readonly searchPlaceholder = $localize`:@@featureServicePlans-searchPlaceholder:Search plans`;
  readonly noMetersAttachedText = $localize`:@@featureServicePlans-noMetersYet:No meters attached yet.`;
  /** Merged schemas per base schema (stable references for the template). */
  private readonly mergedSchemas = new WeakMap<
    ConfigSchemaProperties,
    { key: string; merged: ConfigSchemaProperties }
  >();
  private readonly highlightWord = $localize`:@@featureServicePlans-highlightItem:Highlight`;
  private readonly inventoryArticleWord = $localize`:@@featureServicePlans-inventoryArticleItem:Article`;
  /** Row names of the list editors (screen readers). */
  readonly highlightItemLabel = (row: ServicePlanOrderingHighlight, index: number): string =>
    row.text?.trim() || `${this.highlightWord} ${index + 1}`;
  readonly inventoryArticleItemLabel = (_row: ServicePlanInventoryArticleRow, index: number): string =>
    `${this.inventoryArticleWord} ${index + 1}`;
  readonly meterItemLabel = (row: MeterEditorRow): string => (isMeterDraftRow(row) ? this.newMeterLabel : row.name);
  readonly newMeterLabel = $localize`:@@featureServicePlans-newMeterRow:New meter`;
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
  /** Native multi-selects keep Bootstrap `form-select` (ngValue + compareWith). */
  readonly formSelectClass = 'form-select';

  private readonly plansFacade = inject(ServicePlansFacade);
  private readonly typesFacade = inject(ServiceTypesFacade);
  private readonly scriptsFacade = inject(ScriptsFacade);
  private readonly addonsFacade = inject(AddonsFacade);
  private readonly metersFacade = inject(MetersFacade);
  private readonly servicePlansService = inject(ServicePlansService);
  private readonly serviceTypesService = inject(ServiceTypesService);
  private readonly adminBillingService = inject(AdminBillingService);
  private readonly dnsZonesService = inject(AdminDnsZonesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly notify = inject(NotifyService);

  /** "Customer-selectable DNS zones" of both dialogs (the way back of the DNS zones page's plan offers). */
  readonly dnsZoneOffers = new PlanDnsZoneOffers(this.dnsZonesService, this.destroyRef);
  readonly dnsLabelModes = DNS_LABEL_MODE_OPTIONS;
  /** OS image catalogs of the effective plan providers (both dialogs). */
  readonly osImageCatalogs = new PlanOsImageCatalogs(this.serviceTypesService, this.destroyRef);
  readonly dnsLabelModeLabels = dnsLabelModeLabels();

  readonly createProductDefaultsExpanded = signal(false);
  readonly editProductDefaultsExpanded = signal(false);
  readonly noneServiceTypeLabel = $localize`:@@featureServicePlans-noneType:None (no deployment)`;
  /** Suffix of an integrated stack that is no longer loaded (shown only while a plan still offers it). */
  readonly notAvailableSuffix = $localize`:@@featureServicePlans-stackNotAvailable: (not available)`;
  readonly provisioningSearchPlaceholder = $localize`:@@featureServicePlans-provisioningOptionsSearch:Search stacks and scripts`;
  readonly provisioningNoMatches = $localize`:@@featureServicePlans-provisioningOptionsNoMatches:No options match your search`;
  readonly addonSearchPlaceholder = $localize`:@@featureServicePlans-addonsSearch:Search add-ons`;
  readonly addonNoMatches = $localize`:@@featureServicePlans-addonsNoMatches:No add-ons match your search`;
  readonly dnsZoneSearchPlaceholder = $localize`:@@featureServicePlans-dnsZonesSearch:Search zones`;
  readonly dnsZoneNoMatches = $localize`:@@featureServicePlans-dnsZonesNoMatches:No zones match your search`;
  private readonly pickerMemo = new FpcCheckPickerMemo();
  /** The table page of plans (server paging; the API returns no total, so one extra row tells "has next"). */
  readonly servicePlans = signal<ServicePlanResponse[]>([]);
  readonly plansHasNext = signal(false);
  readonly plansLoading = signal(false);
  readonly plansError = signal<string | null>(null);
  private plansRequest?: Subscription;
  /** Search / page / page size of the table; every change loads one page from the API. */
  readonly paging = dbServerPaging((query) => this.loadPlansPage(query), { url: '' });
  private readonly providerDetailsList = toSignal(this.typesFacade.getProviderDetails$(), {
    initialValue: [] as ProviderDetail[],
  });
  private readonly serviceTypesList = toSignal(this.typesFacade.getServiceTypes$(), {
    initialValue: [] as ServiceTypeResponse[],
  });
  readonly serviceTypes$ = this.typesFacade.getServiceTypes$();
  /** Active scripts of the catalog: admin scripts and integrated scripts (one per integrated stack). */
  private readonly catalogScripts$ = this.scriptsFacade.getActiveScripts$();
  /** Admin scripts, offered as `custom:<id>` options. */
  readonly scripts$ = this.catalogScripts$.pipe(map((scripts) => scripts.filter((script) => !script.integrated)));
  readonly activeAddons$ = this.addonsFacade.getActiveAddons$();
  private readonly activeAddonsList = toSignal(this.activeAddons$, { initialValue: [] as AddonResponse[] });
  private readonly scriptsList = toSignal(this.scripts$, {
    initialValue: [] as ScriptResponse[],
  });
  private readonly catalogScriptsList = toSignal(this.catalogScripts$, { initialValue: [] as ScriptResponse[] });
  /** Integrated scripts (one per integrated stack, offered as `integrated:<moduleKey>`). */
  readonly integratedStacks = computed(() =>
    this.catalogScriptsList().filter((script) => script.integrated === true && !!script.moduleKey),
  );
  readonly activeMeters$ = this.metersFacade.getActiveMeters$();
  /** Combined service types + provider details for template (single async). */
  readonly typesAndProviders$ = combineLatest([
    this.typesFacade.getServiceTypes$(),
    this.typesFacade.getProviderDetails$(),
  ]).pipe(map(([serviceTypes, providerDetails]) => ({ serviceTypes, providerDetails })));
  readonly loadingAny$ = this.plansFacade.getServicePlansLoadingAny$();
  readonly error$ = this.plansFacade.getServicePlansError$();
  readonly mutationError$ = this.plansFacade.getServicePlansMutationError$();
  readonly creating$ = this.plansFacade.getServicePlansCreating$();
  readonly updating$ = this.plansFacade.getServicePlansUpdating$();
  readonly deleting$ = this.plansFacade.getServicePlansDeleting$();

  readonly billingIntervalTypes: BillingIntervalType[] = ['hour', 'day', 'month', 'year', 'once'];
  readonly orderHandlingOptions: ReadonlyArray<{ value: OrderHandling; label: string }> = (
    ['instant', 'confirmation'] as const
  ).map((value) => ({ value, label: getOrderHandlingLabel(value) }));
  readonly planArticleModeOptions: ReadonlyArray<{ value: ServicePlanArticleMode; label: string }> =
    SERVICE_PLAN_ARTICLE_MODES.map((value) => ({ value, label: getPlanArticleModeLabel(value) }));
  readonly taxRates = signal<TaxPreviewRates>({ standard: 19, reduced: 7 });
  /** Global default terms (inherited when a plan leaves its terms empty). */
  readonly documentTermsDefaults = signal<EffectiveDocumentTerms | null>(null);
  createTermsForm: DocumentTermsFormModel = emptyDocumentTermsForm();
  editTermsForm: DocumentTermsFormModel = emptyDocumentTermsForm();
  readonly taxCategoryOptions = computed(() => {
    const rates = this.taxRates();

    return [
      { value: 'standard' as TaxCategory, label: `Standard (${rates.standard}%)` },
      { value: 'reduced' as TaxCategory, label: `Reduced (${rates.reduced}%)` },
    ];
  });

  readonly columns: FpcTableColumn<ServicePlanResponse>[] = [
    {
      id: 'status',
      label: $localize`:@@featureServicePlans-colStatus:Status`,
      type: 'state',
      state: (plan) => activeState(plan.isActive),
    },
    {
      id: 'name',
      label: $localize`:@@featureServicePlans-colName:Plan`,
      value: (plan) => plan.name,
      required: true,
      priority: 1,
    },
    {
      id: 'serviceType',
      label: $localize`:@@featureServiceTypes-colName:Service provider`,
      value: (plan) => this.serviceTypeNameById(this.serviceTypesList(), plan.serviceTypeId),
      priority: 2,
    },
    {
      id: 'interval',
      label: $localize`:@@featureServicePlans-colInterval:Billing interval`,
      value: (plan) => this.billingIntervalLabel(plan),
      priority: 2,
    },
    {
      id: 'price',
      label: $localize`:@@featureAddons-colPrice:Price`,
      value: (plan) => this.formatPlanPrice(plan),
      align: 'end',
      priority: 1,
    },
    {
      id: 'tax',
      label: $localize`:@@featureServicePlans-colTaxRate:Tax rate`,
      value: (plan) => this.planTaxRateLabel(plan),
      align: 'end',
      priority: 3,
    },
    {
      id: 'customerCloud',
      label: $localize`:@@featureServicePlans-colCustomerCloud:Customer cloud`,
      value: (plan) => planCustomerCloudModeLabel(plan),
      priority: 3,
    },
    {
      id: 'customerDns',
      label: $localize`:@@featureServicePlans-colCustomerDns:Customer DNS`,
      value: (plan) => planCustomerDnsModeLabel(plan),
      priority: 3,
    },
    {
      id: 'meters',
      label: $localize`:@@featureAddons-colMeters:Meters`,
      value: (plan) => this.planMeterCount(plan),
      align: 'end',
      priority: 3,
    },
  ];

  readonly deleteLabel = DB_DL_DELETE;
  readonly activateLabel = $localize`:@@featureMeters-bulkActivate:Activate`;
  readonly deactivateLabel = $localize`:@@featureMeters-bulkDeactivate:Deactivate`;
  readonly bulkDeleteTitle = $localize`:@@featureServicePlans-bulkDeleteTitle:Delete plans?`;

  readonly selected = signal<readonly string[]>([]);
  readonly confirmBulkDelete = signal(false);
  readonly selectedPlans = computed(() => {
    const ids = new Set(this.selected());

    return this.servicePlans().filter((plan) => ids.has(plan.id));
  });
  readonly bulkDeleteMessage = computed(
    () =>
      $localize`:@@featureServicePlans-bulkDeleteMessage:${this.selectedPlans().length}:count: selected plans will be deleted. Plans with subscriptions are reported and left as they are.`,
  );
  readonly rowMenu = (plan: ServicePlanResponse): FpcMenuItem[] => [
    { id: 'edit', label: DB_DL_EDIT, icon: 'pencil' },
    ...(this.isNoneServiceType(plan.serviceTypeId)
      ? []
      : [{ id: 'prices', label: this.providerPricesLabel, icon: 'cash-stack' }]),
    { id: 'delete', label: this.deleteLabel, icon: 'trash', danger: true, dividerBefore: true },
    dbCopyIdItem(),
  ];

  createForm: CreateServicePlanDto = this.getDefaultCreateForm();
  editForm: UpdateServicePlanDto & { id: string } = this.getDefaultEditForm();
  /** Articles withdrawn per billing period (each issued period invoice raises withdrawal requests). */
  createInventoryArticles: ServicePlanInventoryArticleRow[] = [];
  editInventoryArticles: ServicePlanInventoryArticleRow[] = [];
  readonly inventoryArticlesMax = SERVICE_PLAN_INVENTORY_ARTICLES_MAX;
  readonly duplicateInventoryArticleError = $localize`:@@featureServicePlans-inventoryArticleDuplicate:This article is already listed.`;
  readonly noProvisioningOptionKey = NO_PROVISIONING_OPTION_KEY;
  createProvisioningOptionKeys = new Set<string>();
  editProvisioningOptionKeys = new Set<string>();
  editStaleCustomConfigIds: string[] = [];
  planToDelete: ServicePlanResponse | null = null;
  /** Plan currently being edited; used to resolve provider schema for edit form. */
  editingPlan: ServicePlanResponse | null = null;
  /** Server types for the current provider when config has basePriceFromField (e.g. serverType). */
  currentServerTypes: ServerType[] = [];
  /** When multi-provider + customer server-type selection, groups for optgroup UI. */
  currentServerTypeGroups: ServerTypeProviderGroup[] = [];
  createAllowedServerTypes: string[] = [];
  editAllowedServerTypes: string[] = [];
  /** Plan allow-list of OS images (canonical ids); empty = every compatible image. */
  createAllowedOsImages: string[] = [];
  editAllowedOsImages: string[] = [];
  createAllowedProviders: string[] = [];
  editAllowedProviders: string[] = [];
  serverTypesLoading = false;
  providerLocationCatalog: ProviderLocationCatalog = new Map();
  providerLocationCatalogs: Record<string, ProviderLocationCatalog> = {};
  providerLocationsLoading = false;
  createAttachedMeters: AttachedMeterResponse[] = [];
  /** Working copy of the edited plan's meters: changes are saved with the modal's Save. */
  editAttachedMeters: AttachedMeterResponse[] = [];
  /** The edited plan's meters as loaded (the modal's Save sends the difference to the working copy). */
  private editMeterSnapshot: AttachedMeterResponse[] = [];
  /** Explicit customer prices per period in other currencies (create / edit form). */
  createCurrencyPrices: CatalogPriceRow[] = [];
  editCurrencyPrices: CatalogPriceRow[] = [];
  /** Currency prices of the plan meter overrides being edited (per modal and meter). */
  readonly overridePrices = new MeterOverridePriceRows();
  /** Currency prices of the customer cloud meter overrides being edited (per modal and meter). */
  readonly customerCloudOverridePrices = new MeterOverridePriceRows();
  /** Explicit customer cloud prices per period in other currencies (create / edit form). */
  customerCloudPriceRows: Record<'create' | 'edit', CatalogPriceRow[]> = { create: [], edit: [] };
  /** Whether the "Pricing for customer cloud accounts" card is open (per modal). */
  readonly customerCloudPricingExpanded: Record<'create' | 'edit', boolean> = { create: true, edit: true };

  /** Template helpers (the shared ng-template's `mode` context is untyped). */
  customerCloudPricingOpen(mode: 'create' | 'edit'): boolean {
    return this.customerCloudPricingExpanded[mode];
  }

  setCustomerCloudPricingOpen(mode: 'create' | 'edit', expanded: boolean): void {
    this.customerCloudPricingExpanded[mode] = expanded;
  }

  /** Setup fee and first price of the plan being created / edited, per price set. */
  readonly startRates: Record<'create' | 'edit', StartRatesForm> = {
    create: emptyStartRatesForm(),
    edit: emptyStartRatesForm(),
  };
  readonly startRateMode = (mode: string): 'create' | 'edit' => (mode === 'create' ? 'create' : 'edit');
  /** Customer price of a first base price: the plan's margins apply like on the regular price. */
  readonly firstPriceEstimates = {
    create: (basePrice: string) => this.firstPriceEstimate('create', basePrice),
    edit: (basePrice: string) => this.firstPriceEstimate('edit', basePrice),
  };
  readonly customerCloudFirstEstimates = {
    create: (basePrice: string) => this.customerCloudFirstEstimate('create', basePrice),
    edit: (basePrice: string) => this.customerCloudFirstEstimate('edit', basePrice),
  };

  private firstPriceEstimate(mode: 'create' | 'edit', basePrice: string): number | null {
    const form = this.planFormFor(mode);

    return this.getEstimatedPrice(basePrice, form.marginPercent, form.marginFixed);
  }

  private customerCloudFirstEstimate(mode: 'create' | 'edit', basePrice: string): number | null {
    const form = this.planFormFor(mode);

    return this.getEstimatedPrice(
      basePrice,
      form.customerCloudMarginPercent ?? undefined,
      form.customerCloudMarginFixed ?? undefined,
    );
  }

  private startRatesPayload(mode: 'create' | 'edit'): StartRatesInput {
    return startRatesPayload(this.startRates[mode], this.planBaseCurrency(mode), {
      recurring: !this.isOnceInterval(mode),
      customPricing: this.customerCloudCustomPricing(mode),
    });
  }

  /** The service type of the form sells domains: one year in advance, no servers, meters or subdomains. */
  isDomainPlanForm(mode: 'create' | 'edit'): boolean {
    const serviceTypeId = mode === 'create' ? this.createForm.serviceTypeId : this.editingPlan?.serviceTypeId;

    return isDomainServiceType(serviceTypeId, this.serviceTypesList(), this.providerDetailsList());
  }

  /** Domain plans with several registrars order every domain at the one with the lowest renewal price. */
  providerSelectionLabel(mode: 'create' | 'edit'): string {
    return this.isDomainPlanForm(mode)
      ? $localize`:@@featureServicePlans-severalRegistrars:Use several registrars`
      : $localize`:@@featureServicePlans-allowCustomerProviderSelection:Allow provider selection`;
  }

  providerSelectionHint(mode: 'create' | 'edit'): string {
    return this.isDomainPlanForm(mode)
      ? $localize`:@@featureServicePlans-severalRegistrarsHelp:Every domain is ordered at the registrar with the lowest renewal price for its ending.`
      : $localize`:@@featureServicePlans-allowCustomerProviderSelectionHelp:Customers can pick a provider from the selected options.`;
  }

  providerConfigKeyLabel(key: string): string {
    return key === DOMAIN_TLDS_CONFIG_KEY
      ? $localize`:@@featureServicePlans-domainTlds:Domain endings customers can order`
      : key;
  }

  providerConfigKeyHint(schema: Record<string, ConfigSchemaProperty>, key: string): string | null | undefined {
    return key === DOMAIN_TLDS_CONFIG_KEY
      ? $localize`:@@featureServicePlans-domainTldsHint:Separated by commas, for example com, net, org. Empty: every ending of the registrar.`
      : this.getProviderConfigPropertyDescription(schema, key);
  }

  customerCloudPriceRowsFor(mode: 'create' | 'edit'): CatalogPriceRow[] {
    return this.customerCloudPriceRows[mode];
  }

  setCustomerCloudPriceRows(mode: 'create' | 'edit', rows: CatalogPriceRow[]): void {
    this.customerCloudPriceRows = { ...this.customerCloudPriceRows, [mode]: rows };
  }
  readonly customerCloudModeOptions: ReadonlyArray<{ value: CustomerCloudAccountMode; label: string }> = [
    { value: 'prohibited', label: $localize`:@@featureServicePlans-customerCloudModeProhibited:Prohibited` },
    { value: 'optional', label: $localize`:@@featureServicePlans-customerCloudModeOptional:Optional` },
    { value: 'required', label: $localize`:@@featureServicePlans-customerCloudModeRequired:Required` },
  ];
  readonly customerCloudPricingOptions: ReadonlyArray<{ value: CustomerCloudPricingMode; label: string }> = [
    { value: 'standard', label: $localize`:@@featureServicePlans-customerCloudPricingStandard:Standard prices` },
    { value: 'custom', label: $localize`:@@featureServicePlans-customerCloudPricingCustom:Custom prices` },
  ];
  planMeterAttachLoading = false;
  /** The modal's Save is sending the meter changes. */
  planMeterSaving = false;
  planMeterAttachError: string | null = null;

  serviceTypeNameById(types: ServiceTypeResponse[] | null, id: string | null | undefined): string {
    if (isNoneServiceTypeId(id)) {
      return this.noneServiceTypeLabel;
    }

    if (!types) return getUnavailableLabel();

    const serviceType = types.find((item) => item.id === id);

    return serviceType?.name?.trim() || getUnavailableLabel();
  }

  isNoneServiceType(serviceTypeId: string | null | undefined): boolean {
    return isNoneServiceTypeId(serviceTypeId);
  }

  intervalTypeLabel(type: BillingIntervalType): string {
    return getBillingIntervalTypeLabel(type);
  }

  /** One-time plans have no recurring settings (interval value, billing day, terms, add-ons). */
  isOnceInterval(form: 'create' | 'edit'): boolean {
    return (form === 'create' ? this.createForm : this.editForm).billingIntervalType === 'once';
  }

  /** Switching to a one-time interval resets the hidden recurring settings to the values the API enforces. */
  onIntervalTypeChange(form: 'create' | 'edit', type: BillingIntervalType): void {
    const target = form === 'create' ? this.createForm : this.editForm;

    target.billingIntervalType = type;

    if (type !== 'once') {
      return;
    }

    target.billingIntervalValue = 1;
    target.billingDayOfMonth = undefined;
    target.cancelAtPeriodEnd = false;
    target.billInAdvance = true;
    target.minCommitmentDays = 0;
    target.noticeDays = 0;
    target.autoRecalculatePriceDaily = false;

    if (target.providerConfigDefaults) {
      delete target.providerConfigDefaults['allowedAddonIds'];
      delete target.providerConfigDefaults['mandatoryAddonIds'];
    }
  }

  billingIntervalLabel(plan: ServicePlanResponse): string {
    return getBillingIntervalLabel(plan.billingIntervalValue, plan.billingIntervalType);
  }

  /** Stored provider prices of a plan, or (null) what the next recalculation changes on all plans. */
  openPrices(plan: ServicePlanResponse | null): void {
    this.pricesPlan.set(plan);
    this.pricesOpen.set(true);
  }

  onRowAction(plan: ServicePlanResponse, action: string): void {
    if (action === 'edit') this.openEditModal(plan);
    else if (action === 'prices') this.openPrices(plan);
    else if (action === 'delete') this.openDeleteConfirm(plan);
    else if (action === 'copy-id') fpcCopyText(plan.id);
  }

  /** Bulk Activate / Deactivate: one `updateServicePlan` per plan whose state changes (same call as Edit). */
  async setActiveSelected(isActive: boolean): Promise<void> {
    const plans = this.selectedPlans().filter((plan) => plan.isActive !== isActive);

    if (plans.length === 0) return;

    const result = await fpcRunBulk(plans, (plan) =>
      firstValueFrom(this.servicePlansService.updateServicePlan(plan.id, { isActive })),
    );

    this.finishBulk(dbBulkSummary(result, (plan) => plan.name));
  }

  /** Bulk Delete: one `deleteServicePlan` per plan. */
  async deleteSelected(): Promise<void> {
    const plans = this.selectedPlans();

    if (plans.length === 0) return;

    const result = await fpcRunBulk(plans, (plan) =>
      firstValueFrom(this.servicePlansService.deleteServicePlan(plan.id)),
    );

    this.finishBulk(dbBulkSummary(result, (plan) => plan.name));
  }

  private finishBulk(result: DbBulkResult): void {
    this.notify.result(result);
    this.selected.set([]);
    this.paging.reload();
  }

  private applyDefaultProvisioningOptionKeys(
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
    serviceTypeId: string | null | undefined,
    form: 'create' | 'edit',
  ): void {
    if (!this.supportsProvisioningOptionsSelection(serviceTypes, providerDetails, serviceTypeId, form)) {
      const target = form === 'create' ? this.createProvisioningOptionKeys : this.editProvisioningOptionKeys;

      target.clear();

      return;
    }

    const target = form === 'create' ? this.createProvisioningOptionKeys : this.editProvisioningOptionKeys;

    target.clear();

    // New plans offer every available integrated stack the provider accepts.
    for (const stack of this.integratedStacks()) {
      if (
        stack.moduleAvailable !== false &&
        this.serviceEnumIncludes(serviceTypes, providerDetails, serviceTypeId, stack.moduleKey as string, form)
      ) {
        target.add(`integrated:${stack.moduleKey}`);
      }
    }

    this.tickProvisioningOptionChildren(form, [...target]);
  }

  private pruneInvalidProvisioningOptionKeys(
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
    serviceTypeId: string | null | undefined,
    form: 'create' | 'edit',
  ): void {
    const target = form === 'create' ? this.createProvisioningOptionKeys : this.editProvisioningOptionKeys;

    for (const optionKey of [...target]) {
      if (
        optionKey.startsWith('integrated:') &&
        !this.serviceEnumIncludes(
          serviceTypes,
          providerDetails,
          serviceTypeId,
          optionKey.slice('integrated:'.length),
          form,
        )
      ) {
        target.delete(optionKey);
      }

      if (
        optionKey === NO_PROVISIONING_OPTION_KEY &&
        !this.serviceEnumIncludes(serviceTypes, providerDetails, serviceTypeId, NO_PROVISIONING_OPTION_KEY, form)
      ) {
        target.delete(optionKey);
      }
    }
  }

  private pruneInactiveCustomProvisioningOptionKeys(
    configs: ScriptResponse[] | null,
    form: 'create' | 'edit',
  ): string[] {
    const activeIds = new Set((configs ?? []).map((cfg) => cfg.id));
    const target = form === 'create' ? this.createProvisioningOptionKeys : this.editProvisioningOptionKeys;
    const removed: string[] = [];

    for (const optionKey of [...target]) {
      if (!optionKey.startsWith('custom:')) {
        continue;
      }

      const configId = optionKey.slice('custom:'.length).trim();

      if (!configId || activeIds.has(configId)) {
        continue;
      }

      target.delete(optionKey);
      removed.push(configId);
    }

    return removed;
  }

  supportsProvisioningOptionsSelection(
    serviceTypes: ServiceTypeResponse[] | null,
    providerDetails: ProviderDetail[] | null,
    serviceTypeId: string | null | undefined,
    form?: 'create' | 'edit',
  ): boolean {
    const schema = this.getProviderSchema(serviceTypes, providerDetails, serviceTypeId, form);
    const serviceEnum = this.getProviderConfigEnum(schema, 'service');

    if (!serviceEnum?.length) {
      return false;
    }

    // The provider schema's `service` enum lists the registered stacks plus custom and none (served live).
    return serviceEnum.some(
      (value) =>
        value === 'custom' ||
        value === NO_PROVISIONING_OPTION_KEY ||
        (typeof value === 'string' && canonicalizeIntegratedProvisioningService(value) !== null),
    );
  }

  serviceEnumIncludes(
    serviceTypes: ServiceTypeResponse[] | null,
    providerDetails: ProviderDetail[] | null,
    serviceTypeId: string | null | undefined,
    value: string,
    form?: 'create' | 'edit',
  ): boolean {
    const schema = this.getProviderSchema(serviceTypes, providerDetails, serviceTypeId, form);
    const serviceEnum = this.getProviderConfigEnum(schema, 'service');

    if (!serviceEnum?.length) {
      return false;
    }

    return serviceEnum.includes(value);
  }

  /** Provisioning options of the picker: offered integrated stacks, no provisioning, then the scripts. */
  provisioningOptionItems(
    form: 'create' | 'edit',
    serviceTypes: ServiceTypeResponse[] | null,
    providerDetails: ProviderDetail[] | null,
    serviceTypeId: string | null | undefined,
  ): FpcCheckPickerItem[] {
    const items: FpcCheckPickerItem[] = [];

    for (const stack of this.integratedStacks()) {
      const optionKey = `integrated:${stack.moduleKey}`;

      if (
        this.serviceEnumIncludes(serviceTypes, providerDetails, serviceTypeId, stack.moduleKey ?? '', form) &&
        (stack.moduleAvailable !== false || this.isProvisioningOptionSelected(form, optionKey))
      ) {
        items.push({
          id: optionKey,
          label: stack.moduleAvailable === false ? stack.name + this.notAvailableSuffix : stack.name,
          hint: stack.description ?? null,
          keywords: stack.moduleKey,
        });
      }
    }

    if (this.serviceEnumIncludes(serviceTypes, providerDetails, serviceTypeId, NO_PROVISIONING_OPTION_KEY, form)) {
      items.push({
        id: NO_PROVISIONING_OPTION_KEY,
        label: $localize`:@@featureServicePlans-provisioningOptionNone:No provisioning (bare server)`,
      });
    }

    for (const script of this.scriptsList() ?? []) {
      items.push({ id: `custom:${script.id}`, label: script.name, hint: script.description ?? null });
    }

    return this.pickerMemo.stable(`${form}:provisioning`, items);
  }

  provisioningOptionIds(form: 'create' | 'edit'): string[] {
    const keys = form === 'create' ? this.createProvisioningOptionKeys : this.editProvisioningOptionKeys;

    return this.pickerMemo.stable(`${form}:provisioning:selected`, [...keys]);
  }

  /** Select-all of the shown provisioning options. */
  toggleProvisioningOptions(form: 'create' | 'edit', optionKeys: readonly string[], checked: boolean): void {
    for (const optionKey of optionKeys) {
      this.toggleProvisioningOption(form, optionKey, checked);
    }
  }

  /** Add-ons of the picker; mandatory and locked ones cannot be unticked (select-all skips them). */
  addonPickerItems(form: 'create' | 'edit', addons: readonly AddonResponse[]): FpcCheckPickerItem[] {
    return this.pickerMemo.stable(
      `${form}:addons`,
      addons.map((addon) => ({
        id: addon.id,
        label: addon.name,
        hint: addon.description ?? null,
        keywords: addon.key,
        disabled: this.isAddonMandatory(form, addon.id) || this.isAddonAllowedLocked(form, addon.id),
      })),
    );
  }

  addonPickerSelectedIds(form: 'create' | 'edit', addons: readonly AddonResponse[]): string[] {
    return this.pickerMemo.stable(
      `${form}:addons:selected`,
      addons.filter((addon) => this.isAddonSelected(form, addon.id)).map((addon) => addon.id),
    );
  }

  /** Select-all of the shown add-ons (same rules as the single checks). */
  toggleAddons(form: 'create' | 'edit', addonIds: readonly string[], checked: boolean): void {
    for (const addonId of addonIds) {
      this.toggleAddon(form, addonId, checked);
    }
  }

  addonById(addons: readonly AddonResponse[], addonId: string): AddonResponse | undefined {
    return addons.find((addon) => addon.id === addonId);
  }

  isProvisioningOptionSelected(form: 'create' | 'edit', optionKey: string): boolean {
    return (form === 'create' ? this.createProvisioningOptionKeys : this.editProvisioningOptionKeys).has(optionKey);
  }

  toggleProvisioningOption(form: 'create' | 'edit', optionKey: string, checked: boolean): void {
    const target = form === 'create' ? this.createProvisioningOptionKeys : this.editProvisioningOptionKeys;

    if (checked) {
      target.add(optionKey);
      this.tickProvisioningOptionChildren(form, [optionKey]);
    } else {
      // The option's children are released (they stay allowed and can be unticked now).
      target.delete(optionKey);
    }
  }

  /** Allowed on the plan: ticked by the admin or locked by a ticked parent addon / provisioning option. */
  isAddonSelected(form: 'create' | 'edit', addonId: string): boolean {
    return this.storedAddonIds(form, 'allowedAddonIds').includes(addonId) || this.isAddonAllowedLocked(form, addonId);
  }

  /** Mandatory on the plan: ticked by the admin or required by a plan-mandatory parent addon. */
  isAddonMandatory(form: 'create' | 'edit', addonId: string): boolean {
    return (
      this.storedAddonIds(form, 'mandatoryAddonIds').includes(addonId) || this.isAddonMandatoryLocked(form, addonId)
    );
  }

  /** A mandatory child of an allowed addon or of a ticked provisioning option: stays allowed. */
  isAddonAllowedLocked(form: 'create' | 'edit', addonId: string): boolean {
    return this.planAddonLocks(form).allowed.has(addonId);
  }

  /** A mandatory child of a plan-mandatory addon: effectively mandatory (the server adds it on save). */
  isAddonMandatoryLocked(form: 'create' | 'edit', addonId: string): boolean {
    return this.planAddonLocks(form).mandatory.has(addonId);
  }

  /** "Required by ..." naming the parent addons / provisioning options that lock this addon. */
  addonLockHint(form: 'create' | 'edit', addonId: string): string | null {
    const sources = this.planAddonLocks(form).allowed.get(addonId) ?? [];
    const names = [...new Set(sources.map((source) => this.lockSourceName(source)))];

    if (names.length === 0) {
      return null;
    }

    const parents = names.join(', ');

    return $localize`:@@featureServicePlans-addonRequiredBy:Required by ${parents}:parents:`;
  }

  toggleAddon(form: 'create' | 'edit', addonId: string, checked: boolean): void {
    if (!checked && (this.isAddonMandatory(form, addonId) || this.isAddonAllowedLocked(form, addonId))) {
      return;
    }

    if (checked) {
      // Ticking an addon ticks its children (stored + declared, transitively) as allowed.
      const addon = this.activeAddonsList().find((entry) => entry.id === addonId);

      this.setStoredAddonIds(form, 'allowedAddonIds', [
        ...this.storedAddonIds(form, 'allowedAddonIds'),
        addonId,
        ...this.availableChildIds(form, childAddonLinksOf(addon)),
      ]);

      return;
    }

    this.setStoredAddonIds(
      form,
      'allowedAddonIds',
      this.storedAddonIds(form, 'allowedAddonIds').filter((id) => id !== addonId),
    );
    this.toggleMandatoryAddon(form, addonId, false);
  }

  toggleMandatoryAddon(form: 'create' | 'edit', addonId: string, checked: boolean): void {
    if (checked) {
      this.toggleAddon(form, addonId, true);
    } else if (this.isAddonMandatoryLocked(form, addonId)) {
      return;
    }

    const current = this.storedAddonIds(form, 'mandatoryAddonIds');

    this.setStoredAddonIds(
      form,
      'mandatoryAddonIds',
      checked ? [...current, addonId] : current.filter((id) => id !== addonId),
    );
  }

  /** Locks of the addon checkboxes from the current allowed / mandatory lists and ticked provisioning options. */
  private planAddonLocks(form: 'create' | 'edit'): PlanAddonLocks {
    return computePlanAddonLocks({
      allowedAddonIds: this.storedAddonIds(form, 'allowedAddonIds'),
      mandatoryAddonIds: this.storedAddonIds(form, 'mandatoryAddonIds'),
      optionKeys: form === 'create' ? this.createProvisioningOptionKeys : this.editProvisioningOptionKeys,
      sources: this.childAddonSources(),
    });
  }

  private childAddonSources(): PlanChildAddonSources {
    return {
      addons: this.activeAddonsList() ?? [],
      scripts: this.scriptsList() ?? [],
      integratedStacks: this.integratedStacks(),
    };
  }

  private lockSourceName(source: PlanAddonLockSource): string {
    if (source.kind === 'addon') {
      return this.activeAddonsList().find((addon) => addon.id === source.addonId)?.name ?? source.addonId;
    }

    if (source.optionKey.startsWith('custom:')) {
      const configId = source.optionKey.slice('custom:'.length);

      return this.scriptsList().find((config) => config.id === configId)?.name ?? configId;
    }

    const stackKey = source.optionKey.slice('integrated:'.length);

    return this.integratedStacks().find((stack) => stack.moduleKey === stackKey)?.name ?? stackKey;
  }

  /** Ticking provisioning options ticks their children (transitively) as allowed. */
  private tickProvisioningOptionChildren(form: 'create' | 'edit', optionKeys: string[]): void {
    const sources = this.childAddonSources();
    const childIds = optionKeys.flatMap((optionKey) =>
      this.availableChildIds(form, provisioningOptionChildLinks(optionKey, sources)),
    );

    if (childIds.length > 0) {
      this.setStoredAddonIds(form, 'allowedAddonIds', [...this.storedAddonIds(form, 'allowedAddonIds'), ...childIds]);
    }
  }

  /** Transitive children of the links that the plan can offer (addons compatible with the plan's provider). */
  private availableChildIds(form: 'create' | 'edit', links: ChildAddonLink[]): string[] {
    if (links.length === 0) {
      return [];
    }

    const serviceTypeId = form === 'create' ? this.createForm.serviceTypeId : this.editingPlan?.serviceTypeId;
    let available: AddonResponse[] = [];

    this.typesAndProviders$.pipe(take(1)).subscribe(({ serviceTypes, providerDetails }) => {
      available = this.availableAddonsForServiceType(
        this.activeAddonsList(),
        serviceTypes,
        providerDetails,
        serviceTypeId,
        form,
      );
    });

    return childAddonClosure(links, available);
  }

  private storedAddonIds(form: 'create' | 'edit', key: 'allowedAddonIds' | 'mandatoryAddonIds'): string[] {
    const defaults = form === 'create' ? this.createForm.providerConfigDefaults : this.editForm.providerConfigDefaults;
    const value = defaults?.[key];

    return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
  }

  private setStoredAddonIds(
    form: 'create' | 'edit',
    key: 'allowedAddonIds' | 'mandatoryAddonIds',
    ids: string[],
  ): void {
    const target = form === 'create' ? this.createForm : this.editForm;
    const next = [...new Set(ids)];

    target.providerConfigDefaults = target.providerConfigDefaults ?? {};

    if (next.length > 0) {
      target.providerConfigDefaults[key] = next;
    } else {
      delete target.providerConfigDefaults[key];
    }
  }

  availableAddonsForServiceType(
    addons: AddonResponse[] | null,
    serviceTypes: ServiceTypeResponse[] | null,
    providerDetails: ProviderDetail[] | null,
    serviceTypeId: string | null | undefined,
    form?: 'create' | 'edit',
  ): AddonResponse[] {
    if (!this.providerSupportsAddons(serviceTypes, providerDetails, serviceTypeId, form)) return [];

    const providerId = this.getProviderId(serviceTypes ?? [], serviceTypeId, form);

    return (addons ?? []).filter(
      (addon) =>
        addon.compatibleProviders.length === 0 ||
        (providerId != null && addon.compatibleProviders.includes(providerId)),
    );
  }

  providerSupportsAddons(
    serviceTypes: ServiceTypeResponse[] | null,
    providerDetails: ProviderDetail[] | null,
    serviceTypeId: string | null | undefined,
    form?: 'create' | 'edit',
  ): boolean {
    const providerId = this.getProviderId(serviceTypes ?? [], serviceTypeId, form);

    return providerDetails?.find((provider) => provider.id === providerId)?.supportsAddons === true;
  }

  attachedMetersFor(mode: string): AttachedMeterResponse[] {
    return mode === 'create' ? this.createAttachedMeters : this.editAttachedMeters;
  }

  availableMetersForPlanAttach(meters: MeterResponse[] | null, mode: string): MeterResponse[] {
    const attachedIds = new Set(this.attachedMetersFor(mode).map((item) => item.meterId));

    return (meters ?? []).filter((meter) => !attachedIds.has(meter.id));
  }

  private setAttachedMeters(mode: string, meters: AttachedMeterResponse[]): void {
    if (mode === 'create') this.createAttachedMeters = meters;
    else this.editAttachedMeters = meters;
  }

  /** Loaded meters of the edited plan: new snapshot and working copy (unsaved meter changes are dropped). */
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

  loadPlanAttachedMeters(planId: string): void {
    this.planMeterAttachLoading = true;
    this.planMeterAttachError = null;
    this.servicePlansService
      .listPlanMeters(planId)
      .pipe(take(1))
      .subscribe({
        next: (meters) => {
          this.setEditAttachedMeters(meters);
          this.planMeterAttachLoading = false;
        },
        error: (error: unknown) => {
          this.planMeterAttachError = this.formatMeterHttpError(error, 'Failed to load plan meters');
          this.planMeterAttachLoading = false;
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

  /** Trash of a row: discards the draft row or removes the meter from the working copy (required / inherited stay). */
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

  /** An override input of a row: kept as typed and applied to the working copy (inherited rows are read only). */
  setMeterEdit(mode: string, meter: AttachedMeterResponse, field: 'price' | 'included', value: string): void {
    if (meter.inherited === true) return;

    const key = `${mode}:${meter.meterId}`;

    this.meterEdits.set(key, { ...this.meterEdits.get(key), [field]: value });

    if (field === 'price') applyMeterUnitPriceOverride(meter, value);
    else applyMeterIncludedUsageOverride(meter, value);
  }

  /** The override's currency prices of a row (working copy). */
  setMeterPrices(mode: string, meter: AttachedMeterResponse, rows: CatalogPriceRow[]): void {
    if (meter.inherited === true) return;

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
   * calls succeeded (errors show above the meter list). Inherited meters are never sent.
   */
  private savePlanMeterChanges(planId: string): Observable<boolean> {
    const changes = meterAttachmentChanges(this.editMeterSnapshot, this.editAttachedMeters);

    if (!hasMeterAttachmentChanges(changes)) return of(true);

    this.planMeterSaving = true;
    this.planMeterAttachError = null;

    return concat(
      saveMeterAttachments(
        changes,
        {
          attach: (dto) => this.servicePlansService.attachPlanMeter(planId, dto),
          update: (meterId, dto) => this.servicePlansService.updatePlanMeter(planId, meterId, dto),
          detach: (meterId) => this.servicePlansService.detachPlanMeter(planId, meterId),
        },
        this.overridePrices,
        'edit',
        (update) => (this.editMeterSnapshot = update(this.editMeterSnapshot)),
        this.customerCloudOverridePrices,
      ),
      of(true),
    ).pipe(
      tap(() => {
        this.planMeterSaving = false;
        this.loadPlanAttachedMeters(planId);
      }),
      catchError((error: unknown) => {
        this.planMeterAttachError =
          error instanceof MeterAttachmentSaveError
            ? this.formatMeterHttpError(error.error, error.fallback)
            : this.formatMeterHttpError(error, 'Failed to save meters');
        this.planMeterSaving = false;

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

  planMeterCount(plan: ServicePlanResponse): number {
    return plan.meters?.length ?? 0;
  }

  /** Create: the DNS zones follow once the new plan exists (same as the pending meters). */
  private flushPendingCreateDnsZoneOffers(offers: DnsPlanZoneOffer[]): void {
    if (offers.length === 0) {
      return;
    }

    this.plansFacade
      .getSelectedServicePlan$()
      .pipe(take(1))
      .subscribe((plan) => {
        if (plan) {
          this.savePlanDnsZoneOffers(plan.id, offers);
        }
      });
  }

  private savePlanDnsZoneOffers(planId: string, offers: DnsPlanZoneOffer[]): void {
    this.dnsZonesService
      .setPlanZoneOffers(planId, offers)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () =>
          this.notify.error(
            $localize`:@@featureServicePlans-dnsZonesSaveFailed:The plan was saved, but its DNS zones could not be saved.`,
          ),
      });
  }

  private flushPendingCreatePlanMeters(pendingMeters?: AttachedMeterResponse[]): void {
    const pending = pendingMeters ?? [...this.createAttachedMeters];

    if (pending.length === 0) {
      return;
    }

    this.plansFacade
      .getSelectedServicePlan$()
      .pipe(
        take(1),
        switchMap((plan) => {
          if (!plan) {
            return of(null);
          }

          return forkJoin(
            pending.map((meter) =>
              this.servicePlansService
                .attachPlanMeter(
                  plan.id,
                  attachMeterPayload(meter, this.overridePrices, 'create', this.customerCloudOverridePrices),
                )
                .pipe(catchError(() => of(null))),
            ),
          );
        }),
        take(1),
      )
      .subscribe(() => this.paging.reload());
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

  private isProvisioningConfigKey(key: string): boolean {
    return key === 'service' || key === 'scriptId' || key === 'scriptIds' || key === 'provisioningOptions';
  }

  planTaxRatePercent(plan: ServicePlanResponse): number {
    return rateForTaxCategory(this.taxRates(), plan.taxCategory ?? 'standard');
  }

  planTaxRateLabel(plan: ServicePlanResponse): string {
    return `${this.planTaxRatePercent(plan)}%`;
  }

  /** Calculates total price from plan (base + margin). Same formula as backend PricingService. */
  getPlanTotalPrice(plan: ServicePlanResponse): number | null {
    return this.getEstimatedPrice(
      plan.basePrice ?? undefined,
      plan.marginPercent ?? undefined,
      plan.marginFixed ?? undefined,
    );
  }

  /** Currency the plan is priced in (EUR unless set otherwise). */
  planBaseCurrencyOf(plan: ServicePlanResponse): string {
    return normalizeCurrency(plan.baseCurrency ?? '', DEFAULT_CURRENCY);
  }

  /**
   * Formats plan price for display in list (e.g. "€4.51" or "-"): in the plan's base currency from the amounts as
   * entered (non-EUR plans), else the EUR price.
   */
  formatPlanPrice(plan: ServicePlanResponse): string {
    const base = this.planBaseCurrencyOf(plan);

    if (base !== DEFAULT_CURRENCY && plan.baseCurrencyBasePrice != null) {
      return this.formatEstimatedPrice(
        this.getEstimatedPrice(
          plan.baseCurrencyBasePrice,
          plan.marginPercent ?? undefined,
          plan.baseCurrencyMarginFixed ?? undefined,
        ),
        base,
      );
    }

    return this.formatEstimatedPrice(this.getPlanTotalPrice(plan));
  }

  /** Customer server type selection or daily recalculation: the provider sets the price, so the plan stays in EUR. */
  isPlanProviderPriced(form: 'create' | 'edit'): boolean {
    const target = form === 'create' ? this.createForm : this.editForm;

    return target.allowCustomerServerTypeSelection === true || target.autoRecalculatePriceDaily === true;
  }

  /** Effective base currency of a plan form (forced to EUR while provider-priced). */
  planBaseCurrency(form: 'create' | 'edit'): string {
    if (this.isPlanProviderPriced(form)) {
      return DEFAULT_CURRENCY;
    }

    const target = form === 'create' ? this.createForm : this.editForm;

    return normalizeCurrency(target.baseCurrency ?? '', DEFAULT_CURRENCY);
  }

  setPlanBaseCurrency(form: 'create' | 'edit', currency: string): void {
    const target = form === 'create' ? this.createForm : this.editForm;

    target.baseCurrency = normalizeCurrency(currency, DEFAULT_CURRENCY);
  }

  /** Resolve provider config schema (properties) for a service type, or null. */
  getProviderSchema(
    serviceTypes: ServiceTypeResponse[] | null,
    providerDetails: ProviderDetail[] | null,
    serviceTypeId: string | null | undefined,
    form?: 'create' | 'edit',
  ): ConfigSchemaProperties | null {
    const providerId = this.getProviderId(serviceTypes, serviceTypeId, form);

    if (!providerId || !providerDetails?.length) return null;

    const detail = providerDetails.find((p) => p.id === providerId);
    const schema = detail?.configSchema as { properties?: ConfigSchemaProperties } | undefined;

    if (!schema?.properties || !form) return schema?.properties ?? null;

    return this.withOtherProviderSettings(schema.properties, providerId, providerDetails, form);
  }

  /** Adds server settings only other selectable providers of the plan have (e.g. a disk size). */
  private withOtherProviderSettings(
    properties: ConfigSchemaProperties,
    providerId: string,
    providerDetails: ProviderDetail[],
    form: 'create' | 'edit',
  ): ConfigSchemaProperties {
    const target = form === 'create' ? this.createForm : this.editForm;
    const selected = form === 'create' ? this.createAllowedProviders : this.editAllowedProviders;

    if (target.allowCustomerProviderSelection !== true || selected.length < 2) return properties;

    const cacheKey = [providerId, ...selected].join('|');
    const cached = this.mergedSchemas.get(properties);

    if (cached?.key === cacheKey) return cached.merged;

    const merged: ConfigSchemaProperties = { ...properties };

    for (const other of selected) {
      const schema = providerDetails.find((entry) => entry.id === other)?.configSchema as
        | { properties?: ConfigSchemaProperties }
        | undefined;

      for (const [key, property] of Object.entries(schema?.properties ?? {})) {
        if (!(key in merged) && !this.isGeographyConfigKey(key) && property.scope === 'server') {
          merged[key] = property;
        }
      }
    }

    this.mergedSchemas.set(properties, { key: cacheKey, merged });

    return merged;
  }

  /** Customers can choose between providers or regions, which can cost differently. */
  planOffersInfrastructureChoice(form: 'create' | 'edit'): boolean {
    const target = form === 'create' ? this.createForm : this.editForm;

    return target.allowCustomerProviderSelection === true || target.allowCustomerLocationSelection === true;
  }

  /** A new default region can offer other server types and prices. */
  onProviderConfigEnumChange(form: 'create' | 'edit', key: string): void {
    if (this.isGeographyConfigKey(key)) {
      this.reloadRegionalServerTypes(form);
    }
  }

  private reloadRegionalServerTypes(form: 'create' | 'edit'): void {
    this.typesAndProviders$.pipe(take(1)).subscribe(({ serviceTypes, providerDetails }) => {
      if (this.planProvidersHaveRegionalCatalog(form, serviceTypes, providerDetails)) {
        this.reloadServerTypesForForm(form, serviceTypes, providerDetails);
      }
    });
  }

  private planProvidersHaveRegionalCatalog(
    form: 'create' | 'edit',
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
  ): boolean {
    const serviceTypeId = form === 'create' ? this.createForm.serviceTypeId : this.editingPlan?.serviceTypeId;

    return this.providersForServerTypeLoad(form, serviceTypes, serviceTypeId).some(
      (id) => providerDetails.find((entry) => entry.id === id)?.hasRegionalCatalog === true,
    );
  }

  /** Default region of a provider whose server types depend on it; undefined for the others. */
  private serverTypeRegion(
    form: 'create' | 'edit',
    providerId: string,
    providerDetails: ProviderDetail[],
  ): string | undefined {
    if (providerDetails.find((entry) => entry.id === providerId)?.hasRegionalCatalog !== true) return undefined;

    if (this.needsPerProviderGeographyDefaults(form)) {
      return this.getDefaultGeographyForProvider(form, providerId) ?? undefined;
    }

    const defaults = (form === 'create' ? this.createForm : this.editForm).providerConfigDefaults ?? {};
    const region = defaults['region'] ?? defaults['location'];

    return typeof region === 'string' && region.trim() ? region.trim() : undefined;
  }

  /** Resolve full provider config schema for a service type (for basePriceFromField etc.). */
  /**
   * True when the merged provider schema has region or location as string with a non-empty string enum (checkout UX).
   */
  supportsCustomerLocationSelection(
    serviceTypes: ServiceTypeResponse[] | null,
    providerDetails: ProviderDetail[] | null,
    serviceTypeId: string | null | undefined,
    form?: 'create' | 'edit',
  ): boolean {
    const full = this.getProviderSchemaFull(serviceTypes, providerDetails, serviceTypeId, form);
    const props = full?.['properties'] as ConfigSchemaProperties | undefined;

    if (!props) return false;

    const ok = (key: 'region' | 'location'): boolean => {
      const p = props[key];

      if (!p || typeof p !== 'object') return false;

      if (String(p.type) !== 'string') return false;

      const e = p.enum;

      return Array.isArray(e) && e.length > 0 && e.every((x) => typeof x === 'string');
    };

    return ok('region') || ok('location');
  }

  supportsCustomerServerTypeSelection(
    serviceTypes: ServiceTypeResponse[] | null,
    providerDetails: ProviderDetail[] | null,
    serviceTypeId: string | null | undefined,
    form?: 'create' | 'edit',
  ): boolean {
    return this.getBasePriceFromField(serviceTypes, providerDetails, serviceTypeId, form) === 'serverType';
  }

  getProviderSchemaFull(
    serviceTypes: ServiceTypeResponse[] | null,
    providerDetails: ProviderDetail[] | null,
    serviceTypeId: string | null | undefined,
    form?: 'create' | 'edit',
  ): Record<string, unknown> | null {
    const providerId = this.getProviderId(serviceTypes, serviceTypeId, form);

    if (!providerId || !providerDetails?.length) return null;

    const detail = providerDetails.find((p) => p.id === providerId);

    return (detail?.configSchema as Record<string, unknown>) ?? null;
  }

  /** Field name that drives base price when selected (e.g. serverType). When set, UI fetches options from server-types API. */
  getBasePriceFromField(
    serviceTypes: ServiceTypeResponse[] | null,
    providerDetails: ProviderDetail[] | null,
    serviceTypeId: string | null | undefined,
    form?: 'create' | 'edit',
  ): string | null {
    const schema = this.getProviderSchemaFull(serviceTypes, providerDetails, serviceTypeId, form);
    const field = schema?.['basePriceFromField'];

    return typeof field === 'string' && field ? field : null;
  }

  /**
   * Effective cloud provider for plan form UI.
   * Customer selection on -> first of plan subset (or type primary).
   * Customer selection off -> pinned plan provider (or type primary when only one).
   */
  resolveFormProviderId(
    form: 'create' | 'edit',
    serviceTypes: ServiceTypeResponse[] | null,
    serviceTypeId: string | null | undefined,
  ): string | null {
    const typeAllowed = this.getServiceTypeAllowedProviders(serviceTypes, serviceTypeId);

    if (typeAllowed.length === 0) {
      return null;
    }

    const planAllowed = (form === 'create' ? this.createAllowedProviders : this.editAllowedProviders).filter((id) =>
      typeAllowed.includes(id),
    );

    return planAllowed[0] ?? typeAllowed[0] ?? null;
  }

  /** Provider id for the given service type (primary), or the plan form effective provider when form is set. */
  getProviderId(
    serviceTypes: ServiceTypeResponse[] | null,
    serviceTypeId: string | null | undefined,
    form?: 'create' | 'edit',
  ): string | null {
    if (form) {
      return this.resolveFormProviderId(form, serviceTypes, serviceTypeId);
    }

    const allowed = this.getServiceTypeAllowedProviders(serviceTypes, serviceTypeId);

    return allowed[0] ?? null;
  }

  readonly multiSelectSearchLabel = BILLING_MULTI_SELECT_LABELS.search;
  readonly multiSelectEmptyLabel = BILLING_MULTI_SELECT_LABELS.empty;

  allowedProviderOptions(
    serviceTypes: ServiceTypeResponse[] | null,
    serviceTypeId: string | null | undefined,
    providers: ProviderDetail[] | null | undefined,
  ): FpcMultiSelectOption[] {
    return this.getServiceTypeAllowedProviders(serviceTypes, serviceTypeId).map((id) => ({
      value: id,
      label: this.providerLabel(id, providers),
    }));
  }

  /** Server types for the multi-select; with several providers the provider name is the option hint. */
  serverTypeMultiOptions(form: 'create' | 'edit'): FpcMultiSelectOption[] {
    const known = new Set(this.currentServerTypes.map((st) => st.id));
    const options =
      this.currentServerTypeGroups.length > 1
        ? this.currentServerTypeGroups.flatMap((group) =>
            group.types.map((st) => ({ value: st.id, label: this.formatServerTypeOptionLabel(st), hint: group.label })),
          )
        : this.currentServerTypes.map((st) => ({ value: st.id, label: this.formatServerTypeOptionLabel(st) }));
    // Allowed types of providers whose list cannot be loaded: visible, so they can be removed.
    const unlisted = (form === 'create' ? this.createAllowedServerTypes : this.editAllowedServerTypes)
      .filter((id) => !known.has(id))
      .map((id) => ({ value: id, label: id }));

    return [...options, ...unlisted];
  }

  /** An empty allow-list offers every server type of the plan's providers. */
  allowsAnyServerType(form: 'create' | 'edit'): boolean {
    const target = form === 'create' ? this.createForm : this.editForm;
    const allowed = form === 'create' ? this.createAllowedServerTypes : this.editAllowedServerTypes;

    return target.allowCustomerServerTypeSelection === true && allowed.length === 0;
  }

  /** Default of a plan with one provider; without an allow-list its price is the base price. */
  onDefaultServerTypeChange(form: 'create' | 'edit', serverTypeId: string): void {
    if (!this.allowsAnyServerType(form)) {
      return;
    }

    if (form === 'create') {
      this.onServerTypeSelectCreate(serverTypeId);
    } else {
      this.onServerTypeSelectEdit(serverTypeId);
    }
  }

  getServiceTypeAllowedProviders(
    serviceTypes: ServiceTypeResponse[] | null,
    serviceTypeId: string | null | undefined,
  ): string[] {
    if (!serviceTypeId?.trim() || !serviceTypes?.length) {
      return [];
    }

    const serviceType = serviceTypes.find((entry) => entry.id === serviceTypeId);

    if (!serviceType) {
      return [];
    }

    const fromList = normalizeAllowedProviders(serviceType.allowedProviders);

    if (fromList.length > 0) {
      return fromList;
    }

    return normalizeAllowedProviders(serviceType.provider ? [serviceType.provider] : []);
  }

  /** Whether a provider of the service type lets customers run services in their own cloud account. */
  supportsCustomerCloudAccounts(
    serviceTypes: ServiceTypeResponse[] | null,
    providerDetails: ProviderDetail[] | null | undefined,
    serviceTypeId: string | null | undefined,
  ): boolean {
    if (isNoneServiceTypeId(serviceTypeId)) return false;

    return this.getServiceTypeAllowedProviders(serviceTypes, serviceTypeId).some(
      (providerId) =>
        providerDetails?.find((detail) => detail.id === providerId)?.supportsCustomerCloudAccounts === true,
    );
  }

  /** The plan form of a modal (customer cloud fields are the same on create and edit). */
  planFormFor(mode: 'create' | 'edit'): CreateServicePlanDto | UpdateServicePlanDto {
    return mode === 'create' ? this.createForm : this.editForm;
  }

  customerCloudModeOf(mode: 'create' | 'edit'): CustomerCloudAccountMode {
    return this.planFormFor(mode).customerCloudAccountMode ?? 'prohibited';
  }

  setCustomerCloudMode(mode: 'create' | 'edit', value: string): void {
    this.planFormFor(mode).customerCloudAccountMode = value as CustomerCloudAccountMode;
  }

  /** Whether own domains of the plan's services may / must be in the customer's own DNS account. */
  customerDnsModeOf(mode: 'create' | 'edit'): CustomerCloudAccountMode {
    return this.planFormFor(mode).customerDnsAccountMode ?? 'prohibited';
  }

  setCustomerDnsMode(mode: 'create' | 'edit', value: string): void {
    this.planFormFor(mode).customerDnsAccountMode = value as CustomerCloudAccountMode;
  }

  /** Customer cloud subscriptions have their own prices (plan allows accounts, custom pricing). */
  customerCloudCustomPricing(mode: 'create' | 'edit'): boolean {
    const form = this.planFormFor(mode);

    return this.customerCloudModeOf(mode) !== 'prohibited' && form.customerCloudPricingMode === 'custom';
  }

  setCustomerCloudPricingMode(mode: 'create' | 'edit', value: string): void {
    this.planFormFor(mode).customerCloudPricingMode = value as CustomerCloudPricingMode;
  }

  setCustomerCloudAmount(
    mode: 'create' | 'edit',
    field: 'customerCloudBasePrice' | 'customerCloudMarginPercent' | 'customerCloudMarginFixed',
    value: string | null | undefined,
  ): void {
    this.planFormFor(mode)[field] = value ?? null;
  }

  /** Estimated customer price per period of the customer cloud price set (base currency). */
  customerCloudEstimate(mode: 'create' | 'edit'): number | null {
    const form = this.planFormFor(mode);

    return this.getEstimatedPrice(
      form.customerCloudBasePrice ?? undefined,
      form.customerCloudMarginPercent ?? undefined,
      form.customerCloudMarginFixed ?? undefined,
    );
  }

  /** Customer cloud fields of the save payload (amounts null when empty; prices only with custom pricing). */
  customerCloudPayload(
    mode: 'create' | 'edit',
    isNone: boolean,
  ): Pick<
    CreateServicePlanDto,
    | 'customerCloudAccountMode'
    | 'customerDnsAccountMode'
    | 'customerCloudPricingMode'
    | 'customerCloudBasePrice'
    | 'customerCloudMarginPercent'
    | 'customerCloudMarginFixed'
    | 'customerCloudPrices'
  > {
    return buildCustomerCloudPlanPayload(
      this.planFormFor(mode),
      isNone,
      this.customerCloudPriceRows[mode],
      this.planBaseCurrency(mode),
    );
  }

  /** Customer cloud meter overrides are shown while customer cloud subscriptions have their own prices. */
  showCustomerCloudMeterOverrides(mode: 'create' | 'edit'): boolean {
    return this.customerCloudCustomPricing(mode);
  }

  supportsCustomerProviderSelection(
    serviceTypes: ServiceTypeResponse[] | null,
    serviceTypeId: string | null | undefined,
  ): boolean {
    return this.getServiceTypeAllowedProviders(serviceTypes, serviceTypeId).length >= 2;
  }

  providerLabel(providerId: string, providers: ProviderDetail[] | null | undefined): string {
    return getProviderDisplayName(providerId, providers);
  }

  compareProviderId = (left: string | null | undefined, right: string | null | undefined): boolean => left === right;

  onAllowCustomerProviderSelectionChange(
    form: 'create' | 'edit',
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
  ): void {
    if (form === 'create') {
      const typeAllowed = this.getServiceTypeAllowedProviders(serviceTypes, this.createForm.serviceTypeId);

      if (this.createForm.allowCustomerProviderSelection !== true) {
        const pin = this.createAllowedProviders.find((id) => typeAllowed.includes(id)) ?? typeAllowed[0] ?? null;

        this.onAllowedProvidersChangeCreate(pin ? [pin] : [], serviceTypes, providerDetails);

        return;
      }

      this.onAllowedProvidersChangeCreate([...typeAllowed], serviceTypes, providerDetails);

      return;
    }

    const typeAllowed = this.getServiceTypeAllowedProviders(serviceTypes, this.editingPlan?.serviceTypeId);

    if (this.editForm.allowCustomerProviderSelection !== true) {
      const pin = this.editAllowedProviders.find((id) => typeAllowed.includes(id)) ?? typeAllowed[0] ?? null;

      this.onAllowedProvidersChangeEdit(pin ? [pin] : [], serviceTypes, providerDetails);

      return;
    }

    this.onAllowedProvidersChangeEdit([...typeAllowed], serviceTypes, providerDetails);
  }

  onPinnedProviderChangeCreate(
    providerId: string | null | undefined,
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
  ): void {
    const pin = typeof providerId === 'string' ? providerId.trim() : '';

    this.onAllowedProvidersChangeCreate(pin ? [pin] : [], serviceTypes, providerDetails);
  }

  onPinnedProviderChangeEdit(
    providerId: string | null | undefined,
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
  ): void {
    const pin = typeof providerId === 'string' ? providerId.trim() : '';

    this.onAllowedProvidersChangeEdit(pin ? [pin] : [], serviceTypes, providerDetails);
  }

  pinnedProviderId(selected: string[]): string | null {
    return selected[0] ?? null;
  }

  onAllowedProvidersChangeCreate(
    selectedIds: unknown,
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
  ): void {
    const typeAllowed = new Set(this.getServiceTypeAllowedProviders(serviceTypes, this.createForm.serviceTypeId));
    const normalized = normalizeAllowedProviders(selectedIds).filter((id) => typeAllowed.has(id));

    this.createAllowedProviders = normalized;
    this.createForm.allowedProviders = [...normalized];
    this.refreshPlanProviderDependentUi('create', serviceTypes, providerDetails);
  }

  onAllowedProvidersChangeEdit(
    selectedIds: unknown,
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
  ): void {
    const typeAllowed = new Set(this.getServiceTypeAllowedProviders(serviceTypes, this.editingPlan?.serviceTypeId));
    const normalized = normalizeAllowedProviders(selectedIds).filter((id) => typeAllowed.has(id));

    this.editAllowedProviders = normalized;
    this.editForm.allowedProviders = [...normalized];
    this.refreshPlanProviderDependentUi('edit', serviceTypes, providerDetails);
  }

  /**
   * When the effective plan provider changes, refresh schema-driven defaults, server types, and locations.
   */
  private refreshPlanProviderDependentUi(
    form: 'create' | 'edit',
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
  ): void {
    const serviceTypeId = form === 'create' ? this.createForm.serviceTypeId : this.editingPlan?.serviceTypeId;

    this.syncProviderConfigDefaultsToSchema(form, serviceTypes, providerDetails, serviceTypeId);
    this.reloadServerTypesForForm(form, serviceTypes, providerDetails);
    this.loadProviderLocationsForForm(form, serviceTypes, providerDetails, serviceTypeId);
    this.refreshOsImageCatalogs(form, serviceTypes, providerDetails);

    if (form === 'create') {
      if (!this.supportsCustomerLocationSelection(serviceTypes, providerDetails, serviceTypeId, 'create')) {
        this.createForm.allowCustomerLocationSelection = false;
      }

      if (!this.supportsCustomerServerTypeSelection(serviceTypes, providerDetails, serviceTypeId, 'create')) {
        this.createForm.allowCustomerServerTypeSelection = false;
        this.createAllowedServerTypes = [];
      }
    } else {
      if (!this.supportsCustomerLocationSelection(serviceTypes, providerDetails, serviceTypeId, 'edit')) {
        this.editForm.allowCustomerLocationSelection = false;
      }

      if (!this.supportsCustomerServerTypeSelection(serviceTypes, providerDetails, serviceTypeId, 'edit')) {
        this.editForm.allowCustomerServerTypeSelection = false;
        this.editAllowedServerTypes = [];
      }
    }

    this.pruneInvalidProvisioningOptionKeys(serviceTypes, providerDetails, serviceTypeId, form);
  }

  /** Align providerConfigDefaults keys/enums with the effective provider schema. */
  private syncProviderConfigDefaultsToSchema(
    form: 'create' | 'edit',
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
    serviceTypeId: string | null | undefined,
  ): void {
    const schema = this.getProviderSchema(serviceTypes, providerDetails, serviceTypeId, form);
    const target = form === 'create' ? this.createForm : this.editForm;

    target.providerConfigDefaults = target.providerConfigDefaults ?? {};

    if (!schema) {
      return;
    }

    const basePriceField = this.getBasePriceFromField(serviceTypes, providerDetails, serviceTypeId, form);
    const schemaKeys = new Set(
      Object.keys(schema).filter((key) => !this.isProvisioningConfigKey(key) && key !== 'env'),
    );
    const preservedKeys = new Set([
      'allowedAddonIds',
      'mandatoryAddonIds',
      'env',
      'serverTypeByProvider',
      'geographyByProvider',
      OS_IMAGE_CONFIG_KEY,
      OS_IMAGE_BY_PROVIDER_KEY,
    ]);

    for (const key of Object.keys(target.providerConfigDefaults)) {
      if (preservedKeys.has(key) || this.isProvisioningConfigKey(key)) {
        continue;
      }

      if (!schemaKeys.has(key)) {
        delete target.providerConfigDefaults[key];
      }
    }

    for (const key of schemaKeys) {
      if (key === basePriceField) {
        continue;
      }

      const enumValues = this.getProviderConfigEnum(schema, key);
      const current = target.providerConfigDefaults[key];

      if (enumValues && enumValues.length > 0) {
        if (current === undefined || current === null || !enumValues.includes(current as string | number)) {
          target.providerConfigDefaults[key] = enumValues[0];
        }

        continue;
      }

      if (current !== undefined) {
        continue;
      }

      if (this.isProductObjectField(schema, key)) {
        target.providerConfigDefaults[key] = {};
      } else if (this.getProviderConfigPropertyType(schema, key) === 'boolean') {
        target.providerConfigDefaults[key] = false;
      } else {
        target.providerConfigDefaults[key] =
          schema[key]?.default ?? (this.getProviderConfigPropertyType(schema, key) === 'number' ? 0 : '');
      }
    }
  }

  private reloadServerTypesForForm(
    form: 'create' | 'edit',
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
  ): void {
    const serviceTypeId = form === 'create' ? this.createForm.serviceTypeId : this.editingPlan?.serviceTypeId;
    const basePriceField = this.getBasePriceFromField(serviceTypes, providerDetails, serviceTypeId, form);

    if (!basePriceField) {
      this.currentServerTypes = [];
      this.currentServerTypeGroups = [];

      return;
    }

    this.loadServerTypesForPlanForm(form, serviceTypes, providerDetails, serviceTypeId);
  }

  getProviderConfigKeys(schema: ConfigSchemaProperties | null): string[] {
    return schema ? Object.keys(schema).filter((key) => !this.isProvisioningConfigKey(key)) : [];
  }

  getServerProviderConfigKeys(schema: ConfigSchemaProperties | null): string[] {
    return getServerProviderConfigKeys(schema, this.getProviderConfigKeys(schema));
  }

  getProductProviderConfigKeysForForm(form: 'create' | 'edit', schema: ConfigSchemaProperties | null): string[] {
    return getProductProviderConfigKeys(
      schema,
      this.getProviderConfigKeys(schema),
      this.getSelectedProductConfigFields(form),
    );
  }

  /** Product config fields the selected integrated stacks read (union of what the stacks declare). */
  getSelectedProductConfigFields(form: 'create' | 'edit'): string[] {
    const optionKeys = form === 'create' ? this.createProvisioningOptionKeys : this.editProvisioningOptionKeys;
    const fields = new Set<string>();

    for (const stack of this.integratedStacks()) {
      if (optionKeys.has(`integrated:${stack.moduleKey}`)) {
        for (const field of stack.productConfigFields ?? []) {
          fields.add(field);
        }
      }
    }

    return [...fields];
  }

  getSelectedCustomConfigIds(form: 'create' | 'edit'): string[] {
    const optionKeys = form === 'create' ? this.createProvisioningOptionKeys : this.editProvisioningOptionKeys;

    return [...optionKeys]
      .filter((key) => key.startsWith('custom:'))
      .map((key) => key.slice('custom:'.length).trim())
      .filter((id) => id.length > 0);
  }

  getProductCustomEnvFields(form: 'create' | 'edit', configs: ScriptResponse[] | null): PlanProductEnvField[] {
    return collectPlanProductEnvFields(configs ?? [], this.getSelectedCustomConfigIds(form));
  }

  hasProductDefaultsSection(
    form: 'create' | 'edit',
    schema: ConfigSchemaProperties | null,
    configs: ScriptResponse[] | null,
  ): boolean {
    return (
      this.getProductProviderConfigKeysForForm(form, schema).length > 0 ||
      this.getProductCustomEnvFields(form, configs).length > 0
    );
  }

  ensureProductEnvDefaults(form: 'create' | 'edit'): Record<string, string> {
    const defaultsRef =
      form === 'create' ? this.createForm.providerConfigDefaults : this.editForm.providerConfigDefaults;

    if (!defaultsRef) {
      if (form === 'create') {
        this.createForm.providerConfigDefaults = {};
      } else {
        this.editForm.providerConfigDefaults = {};
      }
    }

    const defaults = (
      form === 'create' ? this.createForm.providerConfigDefaults : this.editForm.providerConfigDefaults
    ) as Record<string, unknown>;
    const existingEnv = defaults['env'];

    if (!existingEnv || typeof existingEnv !== 'object' || Array.isArray(existingEnv)) {
      defaults['env'] = {};
    }

    return defaults['env'] as Record<string, string>;
  }

  getProductEnvValue(form: 'create' | 'edit', key: string): string {
    const env = this.ensureProductEnvDefaults(form);

    return env[key] ?? '';
  }

  setProductEnvValue(form: 'create' | 'edit', key: string, value: string): void {
    const env = this.ensureProductEnvDefaults(form);

    env[key] = value;
  }

  getProductConfigFieldLabel(key: string): string {
    return humanizeConfigFieldKey(key);
  }

  isProductObjectField(schema: ConfigSchemaProperties | null, key: string): boolean {
    return isObjectSchemaProperty(schema?.[key]);
  }

  getProductObjectFieldKeys(schema: ConfigSchemaProperties | null, key: string): string[] {
    return getObjectSchemaPropertyKeys(schema?.[key]);
  }

  isSensitiveProductConfigField(key: string): boolean {
    return isSensitiveConfigFieldKey(key);
  }

  private ensureProductNestedDefaults(form: 'create' | 'edit', parentKey: string): Record<string, unknown> {
    const defaultsRef =
      form === 'create' ? this.createForm.providerConfigDefaults : this.editForm.providerConfigDefaults;

    if (!defaultsRef) {
      if (form === 'create') {
        this.createForm.providerConfigDefaults = {};
      } else {
        this.editForm.providerConfigDefaults = {};
      }
    }

    const defaults = (
      form === 'create' ? this.createForm.providerConfigDefaults : this.editForm.providerConfigDefaults
    ) as Record<string, unknown>;
    const existing = defaults[parentKey];

    if (!existing || typeof existing !== 'object' || Array.isArray(existing)) {
      defaults[parentKey] = {};
    }

    return defaults[parentKey] as Record<string, unknown>;
  }

  getProductNestedValue(form: 'create' | 'edit', parentKey: string, nestedKey: string): string | number {
    const nested = this.ensureProductNestedDefaults(form, parentKey);
    const value = nested[nestedKey];

    if (typeof value === 'number') {
      return value;
    }

    return typeof value === 'string' ? value : '';
  }

  setProductNestedValue(form: 'create' | 'edit', parentKey: string, nestedKey: string, value: string | number): void {
    const nested = this.ensureProductNestedDefaults(form, parentKey);

    nested[nestedKey] = value;
  }

  getProductNestedPropertyDescription(
    schema: ConfigSchemaProperties | null,
    parentKey: string,
    nestedKey: string,
  ): string {
    const property = getNestedSchemaProperty(schema?.[parentKey], nestedKey);

    return property?.description?.trim() ?? '';
  }

  getProductNestedPropertyEnum(
    schema: ConfigSchemaProperties | null,
    parentKey: string,
    nestedKey: string,
  ): (string | number)[] | null {
    const property = getNestedSchemaProperty(schema?.[parentKey], nestedKey);

    if (!property?.enum?.length) {
      return null;
    }

    const values = property.enum.filter(
      (value): value is string | number =>
        value !== undefined && value !== null && (typeof value === 'string' || typeof value === 'number'),
    );

    return values.length > 0 ? values : null;
  }

  getProductNestedPropertyType(
    schema: ConfigSchemaProperties | null,
    parentKey: string,
    nestedKey: string,
  ): 'string' | 'number' | 'boolean' {
    const type = getSchemaPropertyType(getNestedSchemaProperty(schema?.[parentKey], nestedKey));

    return type === 'number' || type === 'boolean' ? type : 'string';
  }

  getProviderConfigPropertyType(
    schema: ConfigSchemaProperties | null,
    key: string,
  ): 'string' | 'number' | 'boolean' | 'object' {
    return getSchemaPropertyType(schema?.[key]);
  }

  getProviderConfigPropertyDescription(schema: ConfigSchemaProperties | null, key: string): string {
    const prop = schema?.[key];

    return prop && typeof prop === 'object' && 'description' in prop ? String(prop.description) : '';
  }

  /**
   * Returns predefined enum values for a property if present; otherwise null.
   * When non-null and non-empty, the UI should render a select instead of a text/number input.
   */
  getProviderConfigEnum(schema: ConfigSchemaProperties | null, key: string): (string | number)[] | null {
    const prop = schema?.[key];

    if (!prop || typeof prop !== 'object' || !Array.isArray(prop.enum)) return null;

    const arr = prop.enum.filter((v) => v !== undefined && v !== null);

    return arr.length > 0 ? arr : null;
  }

  isGeographyConfigKey(key: string): boolean {
    return key === 'location' || key === 'region';
  }

  formatProviderConfigEnumLabel(key: string, value: string | number): string {
    if (key === 'serverType' && typeof value === 'string') {
      return formatServerTypeIdLabel(this.currentServerTypes, value);
    }

    if (this.isGeographyConfigKey(key) && typeof value === 'string') {
      return formatProvisioningLocationLabel(value, this.providerLocationCatalog);
    }

    return String(value);
  }

  /** When create form service type changes, init providerConfigDefaults from schema and load server types if needed. */
  onCreateServiceTypeIdChange(serviceTypes: ServiceTypeResponse[], providerDetails: ProviderDetail[]): void {
    if (isNoneServiceTypeId(this.createForm.serviceTypeId)) {
      this.createForm.providerConfigDefaults = {};
      this.createForm.allowCustomerLocationSelection = false;
      this.createForm.allowCustomerServerTypeSelection = false;
      this.createForm.allowCustomerProviderSelection = false;
      this.createForm.allowCustomerOsImageSelection = false;
      this.createForm.customerCloudAccountMode = 'prohibited';
      this.createForm.customerDnsAccountMode = 'prohibited';
      this.createForm.autoRecalculatePriceDaily = false;
      this.createAllowedServerTypes = [];
      this.createAllowedOsImages = [];
      this.osImageCatalogs.reset();
      this.createAllowedProviders = [];
      this.createForm.allowedProviders = [];
      this.createProvisioningOptionKeys.clear();
      this.currentServerTypes = [];
      this.currentServerTypeGroups = [];
      this.providerLocationCatalog = new Map();

      return;
    }

    this.createForm.providerConfigDefaults = this.createForm.providerConfigDefaults ?? {};

    if (isDomainServiceType(this.createForm.serviceTypeId, serviceTypes, providerDetails)) {
      // Registries sell years: other intervals are refused.
      this.createForm.billingIntervalType = 'year';
      this.createForm.billingIntervalValue = 1;
      this.createForm.billInAdvance = true;
      this.createForm.autoRecalculatePriceDaily = true;
      this.createForm.allowCustomerProviderSelection = this.supportsCustomerProviderSelection(
        serviceTypes,
        this.createForm.serviceTypeId,
      );
    }

    if (!this.providerSupportsAddons(serviceTypes, providerDetails, this.createForm.serviceTypeId, 'create')) {
      delete this.createForm.providerConfigDefaults['allowedAddonIds'];
      delete this.createForm.providerConfigDefaults['mandatoryAddonIds'];
    }

    if (!this.supportsCustomerCloudAccounts(serviceTypes, providerDetails, this.createForm.serviceTypeId)) {
      this.createForm.customerCloudAccountMode = 'prohibited';
    }

    if (!this.supportsCustomerProviderSelection(serviceTypes, this.createForm.serviceTypeId)) {
      this.createForm.allowCustomerProviderSelection = false;
      this.createAllowedProviders = [];
      this.createForm.allowedProviders = [];
    } else if (this.createForm.allowCustomerProviderSelection !== true) {
      const typeAllowed = this.getServiceTypeAllowedProviders(serviceTypes, this.createForm.serviceTypeId);
      const pin = this.createAllowedProviders.find((id) => typeAllowed.includes(id)) ?? typeAllowed[0] ?? null;

      this.createAllowedProviders = pin ? [pin] : [];
      this.createForm.allowedProviders = [...this.createAllowedProviders];
    } else {
      const typeAllowed = this.getServiceTypeAllowedProviders(serviceTypes, this.createForm.serviceTypeId);

      this.createAllowedProviders = [...typeAllowed];
      this.createForm.allowedProviders = [...typeAllowed];
    }

    this.refreshPlanProviderDependentUi('create', serviceTypes, providerDetails);
    this.applyDefaultProvisioningOptionKeys(serviceTypes, providerDetails, this.createForm.serviceTypeId, 'create');
  }

  private schemaHasGeographyEnum(schema: ConfigSchemaProperties | null): boolean {
    if (!schema) return false;

    return Boolean(this.getProviderConfigEnum(schema, 'location') ?? this.getProviderConfigEnum(schema, 'region'));
  }

  private loadProviderLocations(providerId: string, serviceTypeId?: string | null): void {
    this.providerLocationsLoading = true;
    this.providerLocationCatalog = new Map();
    this.serviceTypesService.getProviderLocations(providerId, serviceTypeId ?? undefined).subscribe({
      next: (locations: ProviderLocation[]) => {
        this.providerLocationCatalog = providerLocationCatalogFromList(locations);
        this.providerLocationsLoading = false;
      },
      error: () => {
        this.providerLocationsLoading = false;
        this.providerLocationCatalog = new Map();
      },
    });
  }

  private providersForServerTypeLoad(
    form: 'create' | 'edit',
    serviceTypes: ServiceTypeResponse[],
    serviceTypeId: string | null | undefined,
  ): string[] {
    const typeAllowed = this.getServiceTypeAllowedProviders(serviceTypes, serviceTypeId);

    if (typeAllowed.length === 0) {
      return [];
    }

    const allowProviderSelection =
      form === 'create'
        ? this.createForm.allowCustomerProviderSelection === true
        : this.editForm.allowCustomerProviderSelection === true;
    const planAllowed = (form === 'create' ? this.createAllowedProviders : this.editAllowedProviders).filter((id) =>
      typeAllowed.includes(id),
    );
    const effectiveProviders = planAllowed.length > 0 ? planAllowed : typeAllowed;

    if (allowProviderSelection) {
      // Load every selectable plan provider so serverTypeByProvider defaults can be edited
      // even when customer server-type selection is off (backend still reads the map at order).
      if (effectiveProviders.length >= 2) {
        return effectiveProviders;
      }

      return effectiveProviders[0] ? [effectiveProviders[0]] : [];
    }

    // Customer selection off: only the pinned (or sole) plan provider.
    const pin = effectiveProviders[0];

    return pin ? [pin] : [];
  }

  private loadServerTypesForPlanForm(
    form: 'create' | 'edit',
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
    serviceTypeId?: string | null,
  ): void {
    const providerIds = this.providersForServerTypeLoad(form, serviceTypes, serviceTypeId);

    if (providerIds.length === 0) {
      this.currentServerTypes = [];
      this.currentServerTypeGroups = [];
      this.serverTypesLoading = false;

      return;
    }

    this.serverTypesLoading = true;
    this.currentServerTypes = [];
    this.currentServerTypeGroups = [];

    forkJoin(
      providerIds.map((providerId) =>
        this.serviceTypesService
          .getProviderServerTypes(
            providerId,
            serviceTypeId ?? undefined,
            undefined,
            this.serverTypeRegion(form, providerId, providerDetails),
          )
          .pipe(
            map((types) => ({ providerId, types })),
            catchError(() => of({ providerId, types: [] as ServerType[] })),
          ),
      ),
    ).subscribe({
      next: (groups) => {
        this.currentServerTypeGroups = groups.map((group) => ({
          providerId: group.providerId,
          label: this.providerLabel(group.providerId, providerDetails),
          types: group.types,
        }));
        this.currentServerTypes = groups.flatMap((group) => group.types);
        this.serverTypesLoading = false;
        this.ensureValidDefaultServerType(form);
      },
      error: () => {
        this.serverTypesLoading = false;
        this.currentServerTypes = [];
        this.currentServerTypeGroups = [];
      },
    });
  }

  /** Drop plan default serverType when it is not in the loaded catalog for the effective provider(s). */
  private ensureValidDefaultServerType(form: 'create' | 'edit'): void {
    const defaults = form === 'create' ? this.createForm.providerConfigDefaults : this.editForm.providerConfigDefaults;

    if (!defaults) {
      return;
    }

    if (this.needsPerProviderServerTypeDefaults(form)) {
      const map = this.getServerTypeByProviderMap(form);
      const keep = new Set(this.currentServerTypeGroups.map((group) => group.providerId));

      for (const providerId of Object.keys(map)) {
        if (!keep.has(providerId)) {
          delete map[providerId];
        }
      }

      for (const group of this.currentServerTypeGroups) {
        const current = map[group.providerId];

        // The list could not be loaded (e.g. no credentials): nothing is known against the stored default.
        if (group.types.length === 0) {
          continue;
        }

        const options = this.serverTypesForProviderDefault(form, group);

        if (current && options.some((entry) => entry.id === current)) {
          continue;
        }

        const fallback = options[0]?.id ?? null;

        if (fallback) {
          map[group.providerId] = fallback;
        } else {
          delete map[group.providerId];
        }
      }

      this.writeServerTypeByProviderMap(form, map);
      this.syncTopLevelServerTypeFromByProvider(form);

      return;
    }

    const current = defaults['serverType'];

    if (typeof current !== 'string' || !current.trim()) {
      return;
    }

    if (this.currentServerTypes.length === 0 || this.currentServerTypes.some((entry) => entry.id === current)) {
      return;
    }

    const fallback = this.currentServerTypes[0]?.id ?? null;

    defaults['serverType'] = fallback;

    if (fallback) {
      if (form === 'create') {
        this.onServerTypeSelectCreate(fallback);
      } else {
        this.onServerTypeSelectEdit(fallback);
      }
    }
  }

  needsPerProviderServerTypeDefaults(form: 'create' | 'edit'): boolean {
    const allowProviderSelection =
      form === 'create'
        ? this.createForm.allowCustomerProviderSelection === true
        : this.editForm.allowCustomerProviderSelection === true;

    if (!allowProviderSelection) {
      return false;
    }

    const planAllowed = form === 'create' ? this.createAllowedProviders : this.editAllowedProviders;

    return planAllowed.length > 1 || this.currentServerTypeGroups.length > 1;
  }

  getServerTypeByProviderMap(form: 'create' | 'edit'): Record<string, string> {
    const defaults = form === 'create' ? this.createForm.providerConfigDefaults : this.editForm.providerConfigDefaults;
    const raw = defaults?.['serverTypeByProvider'];

    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {};
    }

    const out: Record<string, string> = {};

    for (const [providerId, serverType] of Object.entries(raw as Record<string, unknown>)) {
      const provider = typeof providerId === 'string' ? providerId.trim() : '';
      const typeId = typeof serverType === 'string' ? serverType.trim() : '';

      if (provider && typeId) {
        out[provider] = typeId;
      }
    }

    return out;
  }

  getDefaultServerTypeForProvider(form: 'create' | 'edit', providerId: string): string | null {
    return this.getServerTypeByProviderMap(form)[providerId] ?? null;
  }

  serverTypesForProviderDefault(
    form: 'create' | 'edit',
    group: { providerId: string; types: ServerType[] },
  ): ServerType[] {
    const allowServerTypeSelection =
      form === 'create'
        ? this.createForm.allowCustomerServerTypeSelection === true
        : this.editForm.allowCustomerServerTypeSelection === true;

    if (!allowServerTypeSelection) {
      return group.types;
    }

    const allowed = new Set(form === 'create' ? this.createAllowedServerTypes : this.editAllowedServerTypes);
    const filtered = group.types.filter((entry) => allowed.has(entry.id));

    return filtered.length > 0 ? filtered : group.types;
  }

  onDefaultServerTypeForProviderChange(
    form: 'create' | 'edit',
    providerId: string,
    serverTypeId: string | null | undefined,
  ): void {
    const typeId = typeof serverTypeId === 'string' ? serverTypeId.trim() : '';
    const map = this.getServerTypeByProviderMap(form);
    const previous = map[providerId];

    if (!typeId) {
      delete map[providerId];
    } else {
      map[providerId] = typeId;

      const allowServerTypeSelection =
        form === 'create'
          ? this.createForm.allowCustomerServerTypeSelection === true
          : this.editForm.allowCustomerServerTypeSelection === true;
      const allowed = form === 'create' ? this.createAllowedServerTypes : this.editAllowedServerTypes;

      // An empty list allows every type: adding the default would restrict the plan to it.
      if (allowServerTypeSelection && allowed.length > 0 && !allowed.includes(typeId)) {
        // A default typed in for a provider without a list replaces the former one.
        const replaced = this.currentServerTypes.some((st) => st.id === previous) ? undefined : previous;
        const next = [...allowed.filter((id) => id !== replaced), typeId];

        if (form === 'create') {
          this.createAllowedServerTypes = next;
          this.createForm.allowedServerTypes = [...next];
        } else {
          this.editAllowedServerTypes = next;
          this.editForm.allowedServerTypes = [...next];
        }
      }
    }

    this.writeServerTypeByProviderMap(form, map);
    this.syncTopLevelServerTypeFromByProvider(form);
  }

  private writeServerTypeByProviderMap(form: 'create' | 'edit', map: Record<string, string>): void {
    const target = form === 'create' ? this.createForm : this.editForm;

    target.providerConfigDefaults = target.providerConfigDefaults ?? {};

    if (Object.keys(map).length === 0) {
      delete target.providerConfigDefaults['serverTypeByProvider'];
    } else {
      target.providerConfigDefaults['serverTypeByProvider'] = { ...map };
    }
  }

  private syncTopLevelServerTypeFromByProvider(form: 'create' | 'edit'): void {
    const map = this.getServerTypeByProviderMap(form);
    const planAllowed = form === 'create' ? this.createAllowedProviders : this.editAllowedProviders;
    const providerId = planAllowed[0] ?? this.currentServerTypeGroups[0]?.providerId ?? null;
    const defaultId = (providerId && map[providerId]) || Object.values(map)[0] || null;
    const target = form === 'create' ? this.createForm : this.editForm;

    target.providerConfigDefaults = target.providerConfigDefaults ?? {};

    if (defaultId) {
      target.providerConfigDefaults['serverType'] = defaultId;

      if (form === 'create') {
        this.onServerTypeSelectCreate(defaultId);
      } else {
        this.onServerTypeSelectEdit(defaultId);
      }
    }
  }

  private syncServerTypeByProviderFromAllowed(form: 'create' | 'edit'): void {
    if (!this.needsPerProviderServerTypeDefaults(form)) {
      return;
    }

    const allowed = new Set(form === 'create' ? this.createAllowedServerTypes : this.editAllowedServerTypes);
    const map = this.getServerTypeByProviderMap(form);
    const keep = new Set(this.currentServerTypeGroups.map((group) => group.providerId));

    for (const providerId of Object.keys(map)) {
      if (!keep.has(providerId)) {
        delete map[providerId];
      }
    }

    for (const group of this.currentServerTypeGroups) {
      // Every type is allowed, or the provider's list could not be loaded: the default stays.
      if (allowed.size === 0 || group.types.length === 0) {
        continue;
      }

      const selectedInGroup = group.types.map((entry) => entry.id).filter((id) => allowed.has(id));

      if (selectedInGroup.length === 0) {
        delete map[group.providerId];
        continue;
      }

      if (!map[group.providerId] || !selectedInGroup.includes(map[group.providerId])) {
        map[group.providerId] = selectedInGroup[0];
      }
    }

    this.writeServerTypeByProviderMap(form, map);
    this.syncTopLevelServerTypeFromByProvider(form);
  }

  needsPerProviderGeographyDefaults(form: 'create' | 'edit'): boolean {
    const allowProviderSelection =
      form === 'create'
        ? this.createForm.allowCustomerProviderSelection === true
        : this.editForm.allowCustomerProviderSelection === true;

    return allowProviderSelection && this.providersForPlanGeography(form).length > 1;
  }

  providersForPlanGeography(form: 'create' | 'edit'): string[] {
    const planAllowed = form === 'create' ? this.createAllowedProviders : this.editAllowedProviders;

    if (planAllowed.length > 0) {
      return [...planAllowed];
    }

    return this.currentServerTypeGroups.map((group) => group.providerId);
  }

  geographyProviderGroups(
    form: 'create' | 'edit',
    providerDetails: ProviderDetail[] | null | undefined,
  ): Array<{ providerId: string; label: string }> {
    return this.providersForPlanGeography(form).map((providerId) => ({
      providerId,
      label: this.providerLabel(providerId, providerDetails),
    }));
  }

  getGeographyByProviderMap(form: 'create' | 'edit'): Record<string, string> {
    const defaults = form === 'create' ? this.createForm.providerConfigDefaults : this.editForm.providerConfigDefaults;
    const raw = defaults?.['geographyByProvider'];

    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return {};
    }

    const out: Record<string, string> = {};

    for (const [providerId, geography] of Object.entries(raw as Record<string, unknown>)) {
      const provider = typeof providerId === 'string' ? providerId.trim() : '';
      const geo = typeof geography === 'string' ? geography.trim() : '';

      if (provider && geo) {
        out[provider] = geo;
      }
    }

    return out;
  }

  getDefaultGeographyForProvider(form: 'create' | 'edit', providerId: string): string | null {
    return this.getGeographyByProviderMap(form)[providerId] ?? null;
  }

  locationsForProvider(providerId: string): ProviderLocation[] {
    const catalog = this.providerLocationCatalogs[providerId] ?? this.providerLocationCatalog;

    return [...catalog.values()];
  }

  /** Locations for the default of a provider; the stored one when the list could not be loaded (e.g. no credentials). */
  defaultGeographyOptions(form: 'create' | 'edit', providerId: string): Pick<ProviderLocation, 'id' | 'name'>[] {
    const locations = this.locationsForProvider(providerId);
    const stored = this.getDefaultGeographyForProvider(form, providerId);

    return locations.length === 0 && stored ? [{ id: stored, name: stored }] : locations;
  }

  onDefaultGeographyForProviderChange(
    form: 'create' | 'edit',
    providerId: string,
    geographyId: string | null | undefined,
  ): void {
    const geo = typeof geographyId === 'string' ? geographyId.trim() : '';
    const map = this.getGeographyByProviderMap(form);

    if (!geo) {
      delete map[providerId];
    } else {
      map[providerId] = geo;
    }

    this.writeGeographyByProviderMap(form, map);
    this.syncTopLevelGeographyFromByProvider(form);
    this.reloadRegionalServerTypes(form);
  }

  private writeGeographyByProviderMap(form: 'create' | 'edit', map: Record<string, string>): void {
    const target = form === 'create' ? this.createForm : this.editForm;

    target.providerConfigDefaults = target.providerConfigDefaults ?? {};

    if (Object.keys(map).length === 0) {
      delete target.providerConfigDefaults['geographyByProvider'];
    } else {
      target.providerConfigDefaults['geographyByProvider'] = { ...map };
    }
  }

  private syncTopLevelGeographyFromByProvider(form: 'create' | 'edit'): void {
    const map = this.getGeographyByProviderMap(form);
    const planAllowed = form === 'create' ? this.createAllowedProviders : this.editAllowedProviders;
    const providerId = planAllowed[0] ?? Object.keys(map)[0] ?? null;
    const defaultId = (providerId && map[providerId]) || Object.values(map)[0] || null;
    const target = form === 'create' ? this.createForm : this.editForm;

    target.providerConfigDefaults = target.providerConfigDefaults ?? {};

    if (defaultId) {
      target.providerConfigDefaults['location'] = defaultId;
      target.providerConfigDefaults['region'] = defaultId;
    }
  }

  private ensureValidDefaultGeography(form: 'create' | 'edit'): void {
    if (!this.needsPerProviderGeographyDefaults(form)) {
      return;
    }

    const map = this.getGeographyByProviderMap(form);
    const keep = new Set(this.providersForPlanGeography(form));

    for (const providerId of Object.keys(map)) {
      if (!keep.has(providerId)) {
        delete map[providerId];
      }
    }

    for (const providerId of keep) {
      const current = map[providerId];
      const options = this.defaultGeographyOptions(form, providerId);

      if (current && options.some((entry) => entry.id === current)) {
        continue;
      }

      const fallback = options[0]?.id ?? null;

      if (fallback) {
        map[providerId] = fallback;
      } else {
        delete map[providerId];
      }
    }

    this.writeGeographyByProviderMap(form, map);
    this.syncTopLevelGeographyFromByProvider(form);
  }

  private loadProviderLocationsForForm(
    form: 'create' | 'edit',
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
    serviceTypeId: string | null | undefined,
  ): void {
    const schema = this.getProviderSchema(serviceTypes, providerDetails, serviceTypeId, form);

    if (!this.schemaHasGeographyEnum(schema)) {
      this.providerLocationCatalog = new Map();
      this.providerLocationCatalogs = {};
      this.providerLocationsLoading = false;

      return;
    }

    const providerIds = this.needsPerProviderGeographyDefaults(form)
      ? this.providersForPlanGeography(form)
      : (() => {
          const single = this.getProviderId(serviceTypes, serviceTypeId, form);

          return single ? [single] : [];
        })();

    if (providerIds.length === 0) {
      this.providerLocationCatalog = new Map();
      this.providerLocationCatalogs = {};
      this.providerLocationsLoading = false;

      return;
    }

    this.providerLocationsLoading = true;
    this.providerLocationCatalog = new Map();
    this.providerLocationCatalogs = {};

    forkJoin(
      providerIds.map((providerId) =>
        this.serviceTypesService.getProviderLocations(providerId, serviceTypeId ?? undefined).pipe(
          map((locations) => ({ providerId, locations })),
          catchError(() => of({ providerId, locations: [] as ProviderLocation[] })),
        ),
      ),
    ).subscribe({
      next: (groups) => {
        const catalogs: Record<string, ProviderLocationCatalog> = {};

        for (const group of groups) {
          catalogs[group.providerId] = providerLocationCatalogFromList(group.locations);
        }

        this.providerLocationCatalogs = catalogs;
        this.providerLocationCatalog = catalogs[providerIds[0]] ?? new Map();
        this.providerLocationsLoading = false;
        this.ensureValidDefaultGeography(form);
      },
      error: () => {
        this.providerLocationsLoading = false;
        this.providerLocationCatalog = new Map();
        this.providerLocationCatalogs = {};
      },
    });
  }

  private loadServerTypes(providerId: string, serviceTypeId?: string | null): void {
    this.serverTypesLoading = true;
    this.currentServerTypes = [];
    this.currentServerTypeGroups = [];
    this.serviceTypesService.getProviderServerTypes(providerId, serviceTypeId ?? undefined).subscribe({
      next: (list) => {
        this.currentServerTypes = list;
        this.currentServerTypeGroups =
          list.length > 0
            ? [
                {
                  providerId,
                  label: providerId,
                  types: list,
                },
              ]
            : [];
        this.serverTypesLoading = false;
      },
      error: () => {
        this.serverTypesLoading = false;
        this.currentServerTypes = [];
        this.currentServerTypeGroups = [];
      },
    });
  }

  /** When user selects a server type in create form, set base price from selection. */
  onServerTypeSelectCreate(serverTypeId: string): void {
    const st = this.currentServerTypes.find((s) => s.id === serverTypeId);

    if (st?.priceMonthly != null) {
      this.createForm.basePrice = String(st.priceMonthly);
    }
  }

  onAllowedServerTypesChangeCreate(selectedIds: unknown): void {
    const normalized = normalizeAllowedServerTypeIds(selectedIds);

    this.createAllowedServerTypes = normalized;
    this.createForm.allowedServerTypes = [...normalized];

    if (this.needsPerProviderServerTypeDefaults('create')) {
      this.syncServerTypeByProviderFromAllowed('create');

      return;
    }

    if (normalized.length === 0) {
      return;
    }

    const defaultId = normalized[0];

    if (!this.createForm.providerConfigDefaults) {
      this.createForm.providerConfigDefaults = {};
    }

    this.createForm.providerConfigDefaults['serverType'] = defaultId;
    this.onServerTypeSelectCreate(defaultId);
  }

  /** When user selects a server type in edit form, set base price from selection. */
  onServerTypeSelectEdit(serverTypeId: string): void {
    const st = this.currentServerTypes.find((s) => s.id === serverTypeId);

    if (st?.priceMonthly != null) {
      this.editForm.basePrice = String(st.priceMonthly);
    }
  }

  onAllowedServerTypesChangeEdit(selectedIds: unknown): void {
    const normalized = normalizeAllowedServerTypeIds(selectedIds);

    this.editAllowedServerTypes = normalized;
    this.editForm.allowedServerTypes = [...normalized];

    if (this.needsPerProviderServerTypeDefaults('edit')) {
      this.syncServerTypeByProviderFromAllowed('edit');

      return;
    }

    if (normalized.length === 0) {
      return;
    }

    const defaultId = normalized[0];

    if (!this.editForm.providerConfigDefaults) {
      this.editForm.providerConfigDefaults = {};
    }

    this.editForm.providerConfigDefaults['serverType'] = defaultId;
    this.onServerTypeSelectEdit(defaultId);
  }

  getServerTypesForEstimates(form: 'create' | 'edit'): ServerType[] {
    const allow =
      form === 'create'
        ? this.createForm.allowCustomerServerTypeSelection === true
        : this.editForm.allowCustomerServerTypeSelection === true;
    const allowed = form === 'create' ? this.createAllowedServerTypes : this.editAllowedServerTypes;

    if (!allow || allowed.length === 0) {
      return [];
    }

    const allowedSet = new Set(allowed);

    return this.currentServerTypes.filter((st) => allowedSet.has(st.id));
  }

  showPerTypePriceEstimates(form: 'create' | 'edit'): boolean {
    return this.getServerTypesForEstimates(form).length > 1;
  }

  getEstimatedPriceForServerType(form: 'create' | 'edit', serverType: ServerType): number | null {
    const basePrice = form === 'create' ? this.createForm.basePrice : this.editForm.basePrice;
    const marginPercent = form === 'create' ? this.createForm.marginPercent : this.editForm.marginPercent;
    const marginFixed = form === 'create' ? this.createForm.marginFixed : this.editForm.marginFixed;
    const base = serverType.priceMonthly != null ? String(serverType.priceMonthly) : basePrice;

    return this.getEstimatedPrice(base, marginPercent, marginFixed);
  }

  onAllowCustomerServerTypeSelectionChange(form: 'create' | 'edit'): void {
    if (form === 'create') {
      if (this.createForm.allowCustomerServerTypeSelection !== true) {
        this.createAllowedServerTypes = [];
        this.createForm.allowedServerTypes = [];
        this.typesAndProviders$.pipe(take(1)).subscribe(({ serviceTypes, providerDetails }) => {
          this.reloadServerTypesForForm('create', serviceTypes, providerDetails);
        });

        return;
      }

      const current = this.createForm.providerConfigDefaults?.['serverType'];

      if (typeof current === 'string' && current.trim()) {
        this.onAllowedServerTypesChangeCreate([
          current.trim(),
          ...Object.values(this.getServerTypeByProviderMap('create')),
        ]);
      }

      this.typesAndProviders$.pipe(take(1)).subscribe(({ serviceTypes, providerDetails }) => {
        this.reloadServerTypesForForm('create', serviceTypes, providerDetails);
      });

      return;
    }

    if (this.editForm.allowCustomerServerTypeSelection !== true) {
      this.editAllowedServerTypes = [];
      this.editForm.allowedServerTypes = [];
      this.typesAndProviders$.pipe(take(1)).subscribe(({ serviceTypes, providerDetails }) => {
        this.reloadServerTypesForForm('edit', serviceTypes, providerDetails);
      });

      return;
    }

    const current = this.editForm.providerConfigDefaults?.['serverType'];

    if (typeof current === 'string' && current.trim()) {
      this.onAllowedServerTypesChangeEdit([current.trim(), ...Object.values(this.getServerTypeByProviderMap('edit'))]);
    }

    this.typesAndProviders$.pipe(take(1)).subscribe(({ serviceTypes, providerDetails }) => {
      this.reloadServerTypesForForm('edit', serviceTypes, providerDetails);
    });
  }

  formatServerTypeOptionLabel(st: ServerType): string {
    return formatServerTypeOption(st);
  }

  compareServerTypeId = (left: string | null | undefined, right: string | null | undefined): boolean => left === right;

  readonly defaultOsImageLabel = $localize`:@@featureServicePlans-defaultOsImage:Default operating system`;

  defaultOsImageForProviderLabel(providerId: string, providerDetails: ProviderDetail[] | null | undefined): string {
    const provider = this.providerLabel(providerId, providerDetails);

    return $localize`:@@featureServicePlans-defaultOsImageForProvider:Default operating system for ${provider}:provider:`;
  }

  /** Effective plan providers (pinned or allowed, else the service type's) that offer an OS image catalog. */
  osImageProviders(
    form: 'create' | 'edit',
    serviceTypes: ServiceTypeResponse[] | null | undefined,
    providerDetails: ProviderDetail[] | null | undefined,
  ): string[] {
    const serviceTypeId = form === 'create' ? this.createForm.serviceTypeId : this.editingPlan?.serviceTypeId;

    if (isNoneServiceTypeId(serviceTypeId)) {
      return [];
    }

    const typeAllowed = this.getServiceTypeAllowedProviders(serviceTypes ?? null, serviceTypeId);
    const planAllowed = (form === 'create' ? this.createAllowedProviders : this.editAllowedProviders).filter((id) =>
      typeAllowed.includes(id),
    );
    const effective = planAllowed.length > 0 ? planAllowed : typeAllowed;
    const supported = new Set(
      (providerDetails ?? []).filter((detail) => detail.supportsOsImageSelection === true).map((detail) => detail.id),
    );

    return effective.filter((id) => supported.has(id));
  }

  supportsOsImageSelection(
    form: 'create' | 'edit',
    serviceTypes: ServiceTypeResponse[] | null | undefined,
    providerDetails: ProviderDetail[] | null | undefined,
  ): boolean {
    return this.osImageProviders(form, serviceTypes, providerDetails).length > 0;
  }

  /** Several image providers: one default image per provider (`osImageByProvider`). */
  needsPerProviderOsImageDefaults(
    form: 'create' | 'edit',
    serviceTypes: ServiceTypeResponse[] | null | undefined,
    providerDetails: ProviderDetail[] | null | undefined,
  ): boolean {
    return this.osImageProviders(form, serviceTypes, providerDetails).length > 1;
  }

  /** Compatibility each provisioning option (with the plan's mandatory addons) imposes on the image. */
  planOsImageCompatibility(form: 'create' | 'edit'): PlanOptionOsImageCompatibility[] {
    return planOptionOsImageCompatibility({
      optionKeys: form === 'create' ? this.createProvisioningOptionKeys : this.editProvisioningOptionKeys,
      mandatoryAddonIds: this.storedAddonIds(form, 'mandatoryAddonIds'),
      sources: this.childAddonSources(),
    });
  }

  /** Allow-list options: images of the plan providers; those no provisioning option supports are disabled. */
  allowedOsImageMultiOptions(form: 'create' | 'edit'): FpcMultiSelectOption[] {
    const options = planAllowedOsImageOptions(this.osImageCatalogs.merged(), this.planOsImageCompatibility(form));
    const known = new Set(options.map((option) => option.value));
    const stale = (form === 'create' ? this.createAllowedOsImages : this.editAllowedOsImages)
      .filter((id) => !known.has(id))
      .map((id) => ({
        value: id,
        label: id,
        hint: $localize`:@@featureServicePlans-osImageNotOffered:Not offered by the plan's providers`,
      }));

    return [...options, ...stale];
  }

  /** Default image options of one provider (or of the single image provider). */
  defaultOsImageOptions(form: 'create' | 'edit', providerId: string): PlanOsImageOption[] {
    const target = form === 'create' ? this.createForm : this.editForm;

    return planDefaultOsImageOptions(this.osImageCatalogs.catalogFor(providerId), this.planOsImageCompatibility(form), {
      selectionEnabled: target.allowCustomerOsImageSelection === true,
      allowedOsImages: form === 'create' ? this.createAllowedOsImages : this.editAllowedOsImages,
    });
  }

  /** The stored default is not selectable (incompatible, not allowed or not offered): the backend rejects it. */
  isDefaultOsImageInvalid(form: 'create' | 'edit', providerId: string, imageId: string | null): boolean {
    // Unknown while loading or when the catalog could not be loaded (the backend checks it on save).
    if (!imageId || this.osImageCatalogs.loading() || this.osImageCatalogs.catalogFor(providerId).length === 0) {
      return false;
    }

    const option = this.defaultOsImageOptions(form, providerId).find((entry) => entry.id === imageId);

    return !option || option.disabled;
  }

  getDefaultOsImage(form: 'create' | 'edit'): string | null {
    const value = (form === 'create' ? this.createForm : this.editForm).providerConfigDefaults?.[OS_IMAGE_CONFIG_KEY];

    return isValidOsImageId(value) ? value.trim().toLowerCase() : null;
  }

  onDefaultOsImageChange(form: 'create' | 'edit', imageId: string | null | undefined): void {
    const target = form === 'create' ? this.createForm : this.editForm;
    const id = typeof imageId === 'string' ? imageId.trim() : '';

    target.providerConfigDefaults = target.providerConfigDefaults ?? {};

    if (id) {
      target.providerConfigDefaults[OS_IMAGE_CONFIG_KEY] = id;
    } else {
      delete target.providerConfigDefaults[OS_IMAGE_CONFIG_KEY];
    }
  }

  getDefaultOsImageForProvider(form: 'create' | 'edit', providerId: string): string | null {
    const defaults = (form === 'create' ? this.createForm : this.editForm).providerConfigDefaults;

    return normalizeOsImageByProvider(defaults?.[OS_IMAGE_BY_PROVIDER_KEY])[providerId] ?? null;
  }

  onDefaultOsImageForProviderChange(
    form: 'create' | 'edit',
    providerId: string,
    imageId: string | null | undefined,
  ): void {
    const target = form === 'create' ? this.createForm : this.editForm;
    const id = typeof imageId === 'string' ? imageId.trim() : '';

    target.providerConfigDefaults = target.providerConfigDefaults ?? {};

    const map = normalizeOsImageByProvider(target.providerConfigDefaults[OS_IMAGE_BY_PROVIDER_KEY]);

    if (id) {
      map[providerId] = id;
    } else {
      delete map[providerId];
    }

    if (Object.keys(map).length > 0) {
      target.providerConfigDefaults[OS_IMAGE_BY_PROVIDER_KEY] = map;
    } else {
      delete target.providerConfigDefaults[OS_IMAGE_BY_PROVIDER_KEY];
    }
  }

  onAllowCustomerOsImageSelectionChange(form: 'create' | 'edit'): void {
    const target = form === 'create' ? this.createForm : this.editForm;

    if (target.allowCustomerOsImageSelection !== true) {
      this.onAllowedOsImagesChange(form, []);
    }
  }

  onAllowedOsImagesChange(form: 'create' | 'edit', selectedIds: unknown): void {
    const normalized = normalizeAllowedOsImages(selectedIds);

    if (form === 'create') {
      this.createAllowedOsImages = normalized;
      this.createForm.allowedOsImages = [...normalized];
    } else {
      this.editAllowedOsImages = normalized;
      this.editForm.allowedOsImages = [...normalized];
    }
  }

  /** Loads the image catalogs of the effective providers; without image providers the OS settings are cleared. */
  private refreshOsImageCatalogs(
    form: 'create' | 'edit',
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
  ): void {
    const providers = this.osImageProviders(form, serviceTypes, providerDetails);
    const serviceTypeId = form === 'create' ? this.createForm.serviceTypeId : this.editingPlan?.serviceTypeId;

    this.osImageCatalogs.load(providers, serviceTypeId);

    // Provider details not loaded yet: keep the stored settings.
    if (providers.length === 0 && providerDetails.length > 0) {
      const target = form === 'create' ? this.createForm : this.editForm;

      target.allowCustomerOsImageSelection = false;
      this.onAllowedOsImagesChange(form, []);
    }
  }

  /**
   * OS image keys of the submitted defaults: none without image providers; one provider → `osImage` only; several
   * providers → `osImageByProvider` restricted to them (stale provider keys pruned).
   */
  private applyOsImageDefaultsForSubmit(result: Record<string, unknown>, imageProviders: string[]): void {
    const byProvider = normalizeOsImageByProvider(result[OS_IMAGE_BY_PROVIDER_KEY]);
    const single = isValidOsImageId(result[OS_IMAGE_CONFIG_KEY])
      ? (result[OS_IMAGE_CONFIG_KEY] as string).trim().toLowerCase()
      : null;

    delete result[OS_IMAGE_CONFIG_KEY];
    delete result[OS_IMAGE_BY_PROVIDER_KEY];

    if (imageProviders.length === 1 && single) {
      result[OS_IMAGE_CONFIG_KEY] = single;
    }

    if (imageProviders.length > 1) {
      const pruned = Object.fromEntries(
        Object.entries(byProvider).filter(([providerId]) => imageProviders.includes(providerId)),
      );

      if (Object.keys(pruned).length > 0) {
        result[OS_IMAGE_BY_PROVIDER_KEY] = pruned;
      }
    }
  }

  addOrderingHighlight(form: 'create' | 'edit'): void {
    const row: ServicePlanOrderingHighlight = { icon: '', text: '' };

    if (form === 'create') {
      this.createForm.orderingHighlights = [...(this.createForm.orderingHighlights ?? []), row];
    } else {
      this.editForm.orderingHighlights = [...(this.editForm.orderingHighlights ?? []), row];
    }
  }

  removeOrderingHighlight(form: 'create' | 'edit', index: number): void {
    if (form === 'create') {
      const list = [...(this.createForm.orderingHighlights ?? [])];

      list.splice(index, 1);
      this.createForm.orderingHighlights = list;
    } else {
      const list = [...(this.editForm.orderingHighlights ?? [])];

      list.splice(index, 1);
      this.editForm.orderingHighlights = list;
    }
  }

  moveOrderingHighlight(form: 'create' | 'edit', index: number, direction: -1 | 1): void {
    const formRef = form === 'create' ? this.createForm : this.editForm;
    const list = [...(formRef.orderingHighlights ?? [])];
    const next = index + direction;

    if (next < 0 || next >= list.length) return;

    [list[index], list[next]] = [list[next], list[index]];
    formRef.orderingHighlights = list;
  }

  inventoryArticleRows(form: 'create' | 'edit'): ServicePlanInventoryArticleRow[] {
    return form === 'create' ? this.createInventoryArticles : this.editInventoryArticles;
  }

  addInventoryArticleRow(form: 'create' | 'edit'): void {
    const rows = this.inventoryArticleRows(form);

    if (rows.length >= SERVICE_PLAN_INVENTORY_ARTICLES_MAX) return;

    const next: ServicePlanInventoryArticleRow[] = [...rows, { articleId: null, quantity: 1, mode: 'per_period' }];

    if (form === 'create') {
      this.createInventoryArticles = next;
    } else {
      this.editInventoryArticles = next;
    }
  }

  removeInventoryArticleRow(form: 'create' | 'edit', index: number): void {
    const next = this.inventoryArticleRows(form).filter((_, rowIndex) => rowIndex !== index);

    if (form === 'create') {
      this.createInventoryArticles = next;
    } else {
      this.editInventoryArticles = next;
    }
  }

  isInventoryArticlesValid(form: 'create' | 'edit'): boolean {
    return areServicePlanInventoryArticleRowsValid(this.inventoryArticleRows(form));
  }

  isDuplicateInventoryArticle(form: 'create' | 'edit', index: number): boolean {
    return isDuplicateServicePlanInventoryArticle(this.inventoryArticleRows(form), index);
  }

  private sanitizeOrderingHighlights(
    highlights: ServicePlanOrderingHighlight[] | undefined,
  ): ServicePlanOrderingHighlight[] {
    if (!highlights?.length) return [];

    return highlights
      .map((h) => ({ icon: h.icon?.trim() ?? '', text: h.text?.trim() ?? '' }))
      .filter((h) => h.icon.length > 0 && h.text.length > 0);
  }

  orderingHighlightCount(plan: ServicePlanResponse): number {
    return plan.orderingHighlights?.length ?? 0;
  }

  /** Parses form value to number; returns 0 for empty/invalid. */
  private parseFormNumber(value: string | number | undefined): number {
    if (value === undefined || value === null) return 0;

    const n = typeof value === 'number' ? value : Number(String(value).trim());

    return Number.isFinite(n) ? n : 0;
  }

  /**
   * Estimated total price from base + margin (same formula as backend PricingService).
   * Returns null when base price is missing or invalid.
   */
  getEstimatedPrice(
    basePrice: string | number | undefined,
    marginPercent: string | number | undefined,
    marginFixed: string | number | undefined,
  ): number | null {
    const base = this.parseFormNumber(basePrice);

    if (base <= 0) return null;

    const marginPct = this.parseFormNumber(marginPercent);
    const marginFix = this.parseFormNumber(marginFixed);

    return base + base * (marginPct / 100) + marginFix;
  }

  /** Formats estimated price for display (e.g. "€4.51" or "-"). */
  formatEstimatedPrice(total: number | null, currency: string = DEFAULT_CURRENCY): string {
    if (total === null) return '-';

    return formatBillingMoney(total, currency);
  }

  getEstimatedPriceBreakdown(
    basePrice: string | number | undefined,
    marginPercent: string | number | undefined,
    marginFixed: string | number | undefined,
    taxCategory: TaxCategory = 'standard',
  ): { net: number; tax: number; gross: number; taxRate: number } | null {
    const net = this.getEstimatedPrice(basePrice, marginPercent, marginFixed);

    if (net === null) return null;

    const taxRate = rateForTaxCategory(this.taxRates(), taxCategory);

    return computeLineTotalsFromRate(1, net, taxRate);
  }

  formatEstimatedPriceBreakdown(
    basePrice: string | number | undefined,
    marginPercent: string | number | undefined,
    marginFixed: string | number | undefined,
    taxCategory: TaxCategory = 'standard',
    currency: string = DEFAULT_CURRENCY,
  ): string {
    const breakdown = this.getEstimatedPriceBreakdown(basePrice, marginPercent, marginFixed, taxCategory);

    if (!breakdown) return '-';

    return `${formatBillingMoney(breakdown.net, currency)} + ${formatBillingMoney(breakdown.tax, currency)} VAT (${breakdown.taxRate}%) = ${formatBillingMoney(breakdown.gross, currency)}`;
  }

  private getDefaultCreateForm(): CreateServicePlanDto {
    return {
      serviceTypeId: null,
      name: '',
      description: '',
      billingIntervalType: 'month',
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      cancelAtPeriodEnd: true,
      billInAdvance: false,
      autoRecalculatePriceDaily: false,
      minCommitmentDays: 0,
      noticeDays: 0,
      baseCurrency: DEFAULT_CURRENCY,
      basePrice: undefined,
      marginPercent: undefined,
      marginFixed: undefined,
      providerConfigDefaults: {},
      orderingHighlights: [],
      allowCustomerLocationSelection: false,
      allowCustomerServerTypeSelection: false,
      allowedServerTypes: [],
      allowCustomerProviderSelection: false,
      allowedProviders: [],
      allowCustomerOsImageSelection: false,
      allowedOsImages: [],
      taxCategory: 'standard',
      orderHandling: 'instant',
      isActive: true,
    };
  }

  private getDefaultEditForm(): UpdateServicePlanDto & { id: string } {
    return {
      id: '',
      name: '',
      description: '',
      billingIntervalType: 'month',
      billingIntervalValue: 1,
      billingDayOfMonth: undefined,
      cancelAtPeriodEnd: false,
      billInAdvance: false,
      autoRecalculatePriceDaily: false,
      minCommitmentDays: 0,
      noticeDays: 0,
      baseCurrency: DEFAULT_CURRENCY,
      basePrice: undefined,
      marginPercent: undefined,
      marginFixed: undefined,
      providerConfigDefaults: {},
      orderingHighlights: [],
      allowCustomerLocationSelection: false,
      allowCustomerServerTypeSelection: false,
      allowedServerTypes: [],
      allowCustomerProviderSelection: false,
      allowedProviders: [],
      allowCustomerOsImageSelection: false,
      allowedOsImages: [],
      taxCategory: 'standard',
      orderHandling: 'instant',
      migrateExistingSubscriptions: false,
      isActive: true,
    };
  }

  ngOnInit(): void {
    this.typesFacade.loadServiceTypes();
    this.typesFacade.loadProviderDetails();
    this.scriptsFacade.loadScripts();
    this.addonsFacade.loadAddons();
    this.metersFacade.loadMeters();
    this.refreshIssuerTaxRates();
    this.refreshDocumentTermsDefaults();
    this.registerModalCloseWatchers();
  }

  /** Reloads the current table page (table toolbar refresh). */
  onRefresh(): void {
    this.paging.reload();
  }

  /**
   * Loads one table page: `pageSize + 1` rows from `offset`, the extra row only tells whether a next page exists. An
   * empty page beyond the first (e.g. after deleting its last plan) falls back to the previous page.
   */
  private loadPlansPage(query: DbPageQuery): void {
    this.plansRequest?.unsubscribe();
    this.plansLoading.set(true);
    this.plansRequest = this.servicePlansService
      .listServicePlans({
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

          this.servicePlans.set(rows.slice(0, query.pageSize));
          this.plansHasNext.set(rows.length > query.pageSize);
          this.plansLoading.set(false);
          this.plansError.set(null);
        },
        error: (error: unknown) => {
          this.plansLoading.set(false);
          this.plansError.set(listErrorMessage(error));
        },
      });
  }

  private refreshIssuerTaxRates(): void {
    this.adminBillingService
      .previewTax({})
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (preview) => this.taxRates.set(preview.rates),
        error: () => undefined,
      });
  }

  private refreshDocumentTermsDefaults(): void {
    this.adminBillingService
      .getDocumentTermsDefaults()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (defaults) => this.documentTermsDefaults.set(defaults),
        error: () => undefined,
      });
  }

  isDocumentTermsFormValid(form: DocumentTermsFormModel): boolean {
    return isDocumentTermsFormValid(form);
  }

  openCreateModal(): void {
    this.resetCreateForm();
    this.metersFacade.loadMeters();
    this.planMeterAttachError = null;
    this.currentServerTypes = [];
    this.currentServerTypeGroups = [];
    this.createAllowedServerTypes = [];
    this.createAllowedProviders = [];
    this.createAllowedOsImages = [];
    this.osImageCatalogs.reset();
    this.serverTypesLoading = false;
    this.providerLocationCatalog = new Map();
    this.providerLocationsLoading = false;
    this.resetProductDefaultsCollapse('create');
    this.dnsZoneOffers.load('create');
    showModal(this.createModalOpen);
  }

  openEditModal(plan: ServicePlanResponse): void {
    this.editingPlan = plan;
    this.metersFacade.loadMeters();
    this.planMeterAttachError = null;
    this.planMeterSaving = false;
    // Reopening discards unsaved meter changes: the loaded meters are the new snapshot and working copy.
    this.setEditAttachedMeters(plan.meters ?? []);
    this.editCurrencyPrices = catalogPriceRows(plan.prices);
    this.startRates.edit = startRatesForm(plan.startRates, this.planBaseCurrencyOf(plan));
    this.customerCloudPriceRows = { ...this.customerCloudPriceRows, edit: catalogPriceRows(plan.customerCloudPrices) };
    this.loadPlanAttachedMeters(plan.id);
    this.currentServerTypes = [];
    this.currentServerTypeGroups = [];
    this.editAllowedServerTypes = plan.allowCustomerServerTypeSelection
      ? normalizeAllowedServerTypeIds(plan.allowedServerTypes)
      : [];
    this.editAllowedProviders = normalizeAllowedProviders(plan.allowedProviders);
    this.editAllowedOsImages = plan.allowCustomerOsImageSelection ? normalizeAllowedOsImages(plan.allowedOsImages) : [];
    this.osImageCatalogs.reset();
    this.serverTypesLoading = false;
    this.providerLocationCatalog = new Map();
    this.providerLocationsLoading = false;
    this.editProvisioningOptionKeys = new Set(planProvisioningOptionKeysFromDefaults(plan.providerConfigDefaults));
    this.editStaleCustomConfigIds = [];
    this.editTermsForm = documentTermsFormFromTerms(plan);
    const baseCurrency = this.planBaseCurrencyOf(plan);
    const enteredInBase = baseCurrency !== DEFAULT_CURRENCY;

    this.editForm = {
      id: plan.id,
      name: plan.name,
      description: plan.description ?? '',
      billingIntervalType: plan.billingIntervalType,
      billingIntervalValue: plan.billingIntervalValue,
      billingDayOfMonth: plan.billingDayOfMonth ?? undefined,
      cancelAtPeriodEnd: plan.cancelAtPeriodEnd,
      billInAdvance: plan.billInAdvance === true,
      autoRecalculatePriceDaily: plan.autoRecalculatePriceDaily === true,
      minCommitmentDays: plan.minCommitmentDays,
      noticeDays: plan.noticeDays,
      baseCurrency,
      // Non-EUR plans: the amounts as entered in the base currency (basePrice / marginFixed are the derived EUR values).
      basePrice: (enteredInBase ? (plan.baseCurrencyBasePrice ?? plan.basePrice) : plan.basePrice) ?? undefined,
      marginPercent: plan.marginPercent ?? undefined,
      marginFixed: (enteredInBase ? (plan.baseCurrencyMarginFixed ?? plan.marginFixed) : plan.marginFixed) ?? undefined,
      providerConfigDefaults:
        plan.providerConfigDefaults && Object.keys(plan.providerConfigDefaults).length > 0
          ? { ...plan.providerConfigDefaults }
          : {},
      orderingHighlights: plan.orderingHighlights?.length
        ? plan.orderingHighlights.map((h) => ({ icon: h.icon, text: h.text }))
        : [],
      allowCustomerLocationSelection: plan.allowCustomerLocationSelection === true,
      allowCustomerServerTypeSelection: plan.allowCustomerServerTypeSelection === true,
      allowedServerTypes: normalizeAllowedServerTypeIds(plan.allowedServerTypes),
      allowCustomerProviderSelection: plan.allowCustomerProviderSelection === true,
      allowedProviders: normalizeAllowedProviders(plan.allowedProviders),
      allowCustomerOsImageSelection: plan.allowCustomerOsImageSelection === true,
      allowedOsImages: [...this.editAllowedOsImages],
      taxCategory: plan.taxCategory ?? 'standard',
      orderHandling: plan.orderHandling ?? 'instant',
      migrateExistingSubscriptions: false,
      isActive: plan.isActive,
      ...customerCloudPlanFormFields(plan, enteredInBase),
    };
    this.editInventoryArticles = servicePlanInventoryArticleRowsFromPlan(plan.inventoryArticles);
    combineLatest([this.typesAndProviders$, this.scripts$])
      .pipe(take(1))
      .subscribe(([{ serviceTypes, providerDetails }, scripts]) => {
        this.pruneInvalidProvisioningOptionKeys(serviceTypes, providerDetails, plan.serviceTypeId, 'edit');
        this.editStaleCustomConfigIds = this.pruneInactiveCustomProvisioningOptionKeys(scripts, 'edit');

        if (
          plan.allowCustomerProviderSelection !== true &&
          this.supportsCustomerProviderSelection(serviceTypes, plan.serviceTypeId)
        ) {
          const typeAllowed = this.getServiceTypeAllowedProviders(serviceTypes, plan.serviceTypeId);
          const pin = this.editAllowedProviders.find((id) => typeAllowed.includes(id)) ?? typeAllowed[0] ?? null;

          this.editAllowedProviders = pin ? [pin] : [];
          this.editForm.allowedProviders = [...this.editAllowedProviders];
        }

        this.refreshPlanProviderDependentUi('edit', serviceTypes, providerDetails);
      });
    this.resetProductDefaultsCollapse('edit');
    this.dnsZoneOffers.load('edit', plan.id);
    showModal(this.editModalOpen);
  }

  openDeleteConfirm(plan: ServicePlanResponse): void {
    this.planToDelete = plan;
    showModal(this.deleteConfirmModalOpen);
  }

  onSubmitCreate(): void {
    // Null serviceTypeId means no deployment; only name is required.
    if (!this.createForm.name?.trim() || !this.isInventoryArticlesValid('create')) return;

    const isNone = isNoneServiceTypeId(this.createForm.serviceTypeId);
    const serviceTypeId = isNone ? null : this.createForm.serviceTypeId!.trim();

    this.typesAndProviders$.pipe(take(1)).subscribe(({ serviceTypes, providerDetails }) => {
      if (!isNone && serviceTypeId) {
        this.pruneInvalidProvisioningOptionKeys(serviceTypes, providerDetails, serviceTypeId, 'create');
      }

      this.scripts$.pipe(take(1)).subscribe((scripts) => {
        if (!isNone) {
          this.pruneInactiveCustomProvisioningOptionKeys(scripts, 'create');
        }

        const providerConfigDefaults = isNone
          ? {}
          : this.buildProviderConfigDefaultsForSubmit(
              this.createForm.providerConfigDefaults,
              this.createProvisioningOptionKeys,
              'create',
            );
        const osImageProviders = isNone ? [] : this.osImageProviders('create', serviceTypes, providerDetails);
        const allowOsImageSelection =
          osImageProviders.length > 0 && this.createForm.allowCustomerOsImageSelection === true;

        this.applyOsImageDefaultsForSubmit(providerConfigDefaults, osImageProviders);
        const orderingHighlights = this.sanitizeOrderingHighlights(this.createForm.orderingHighlights);
        const inventoryArticles = servicePlanInventoryArticlesForSubmit(this.createInventoryArticles);

        this.plansFacade.createServicePlan({
          serviceTypeId,
          name: this.createForm.name.trim(),
          description: this.createForm.description?.trim() || undefined,
          billingIntervalType: this.createForm.billingIntervalType,
          billingIntervalValue: requiredNumberInput(this.createForm.billingIntervalValue, 1) || 1,
          billingDayOfMonth: optionalNumberInput(this.createForm.billingDayOfMonth),
          cancelAtPeriodEnd: this.createForm.cancelAtPeriodEnd ?? true,
          billInAdvance: this.createForm.billInAdvance === true,
          autoRecalculatePriceDaily: isNone ? false : this.createForm.autoRecalculatePriceDaily === true,
          minCommitmentDays: requiredNumberInput(this.createForm.minCommitmentDays),
          noticeDays: requiredNumberInput(this.createForm.noticeDays),
          baseCurrency: this.planBaseCurrency('create'),
          basePrice: this.createForm.basePrice?.trim() || undefined,
          marginPercent: this.createForm.marginPercent?.trim() || undefined,
          marginFixed: this.createForm.marginFixed?.trim() || undefined,
          providerConfigDefaults: Object.keys(providerConfigDefaults).length > 0 ? providerConfigDefaults : undefined,
          orderingHighlights: orderingHighlights.length > 0 ? orderingHighlights : undefined,
          allowCustomerLocationSelection: isNone ? false : this.createForm.allowCustomerLocationSelection === true,
          allowCustomerServerTypeSelection: isNone ? false : this.createForm.allowCustomerServerTypeSelection === true,
          allowedServerTypes:
            !isNone && this.createForm.allowCustomerServerTypeSelection === true
              ? [...this.createAllowedServerTypes]
              : undefined,
          allowCustomerProviderSelection: isNone ? false : this.createForm.allowCustomerProviderSelection === true,
          allowedProviders: isNone
            ? undefined
            : this.supportsCustomerProviderSelection(serviceTypes, this.createForm.serviceTypeId)
              ? [...this.createAllowedProviders]
              : undefined,
          allowCustomerOsImageSelection: allowOsImageSelection,
          allowedOsImages: allowOsImageSelection ? [...this.createAllowedOsImages] : undefined,
          taxCategory: this.createForm.taxCategory ?? 'standard',
          orderHandling: this.createForm.orderHandling ?? 'instant',
          inventoryArticles: inventoryArticles.length > 0 ? inventoryArticles : undefined,
          ...documentTermsFormToInput(this.createTermsForm),
          isActive: this.createForm.isActive ?? true,
          prices: catalogPricesPayload(this.createCurrencyPrices, this.planBaseCurrency('create')),
          ...this.customerCloudPayload('create', isNone),
          startRates: this.startRatesPayload('create'),
        });
      });
    });
  }

  /** Edit Save: the meter changes first (detach, attach, update), then the plan itself. */
  onSubmitEdit(): void {
    if (!this.editForm.id || !this.isInventoryArticlesValid('edit') || this.planMeterSaving) return;

    const planId = this.editForm.id;
    const isNone = isNoneServiceTypeId(this.editingPlan?.serviceTypeId);

    this.typesAndProviders$.pipe(take(1)).subscribe(({ serviceTypes, providerDetails }) => {
      const serviceTypeId = this.editingPlan?.serviceTypeId?.trim();

      if (serviceTypeId && !isNone) {
        this.pruneInvalidProvisioningOptionKeys(serviceTypes, providerDetails, serviceTypeId, 'edit');
      }

      this.scripts$.pipe(take(1)).subscribe((scripts) => {
        this.editStaleCustomConfigIds = isNone ? [] : this.pruneInactiveCustomProvisioningOptionKeys(scripts, 'edit');

        const providerConfigDefaults = isNone
          ? {}
          : this.buildProviderConfigDefaultsForSubmit(
              this.editForm.providerConfigDefaults,
              this.editProvisioningOptionKeys,
              'edit',
            );
        const osImageProviders = isNone ? [] : this.osImageProviders('edit', serviceTypes, providerDetails);
        const allowOsImageSelection =
          osImageProviders.length > 0 && this.editForm.allowCustomerOsImageSelection === true;

        this.applyOsImageDefaultsForSubmit(providerConfigDefaults, osImageProviders);
        const orderingHighlights = this.sanitizeOrderingHighlights(this.editForm.orderingHighlights);
        const dto: UpdateServicePlanDto = {
          name: this.editForm.name,
          description: this.editForm.description,
          billingIntervalType: this.editForm.billingIntervalType,
          billingIntervalValue: requiredNumberInput(this.editForm.billingIntervalValue, 1) || 1,
          billingDayOfMonth: optionalNumberInput(this.editForm.billingDayOfMonth),
          cancelAtPeriodEnd: this.editForm.cancelAtPeriodEnd,
          billInAdvance: this.editForm.billInAdvance === true,
          autoRecalculatePriceDaily: isNone ? false : this.editForm.autoRecalculatePriceDaily === true,
          minCommitmentDays: requiredNumberInput(this.editForm.minCommitmentDays),
          noticeDays: requiredNumberInput(this.editForm.noticeDays),
          baseCurrency: this.planBaseCurrency('edit'),
          basePrice: this.editForm.basePrice?.trim() || undefined,
          marginPercent: this.editForm.marginPercent?.trim() || undefined,
          marginFixed: this.editForm.marginFixed?.trim() || undefined,
          providerConfigDefaults: Object.keys(providerConfigDefaults).length > 0 ? providerConfigDefaults : undefined,
          orderingHighlights,
          allowCustomerLocationSelection: isNone ? false : this.editForm.allowCustomerLocationSelection,
          allowCustomerServerTypeSelection: isNone ? false : this.editForm.allowCustomerServerTypeSelection,
          allowedServerTypes:
            !isNone && this.editForm.allowCustomerServerTypeSelection === true ? [...this.editAllowedServerTypes] : [],
          allowCustomerProviderSelection: isNone ? false : this.editForm.allowCustomerProviderSelection,
          allowedProviders: isNone
            ? []
            : this.supportsCustomerProviderSelection(serviceTypes, serviceTypeId)
              ? [...this.editAllowedProviders]
              : [],
          allowCustomerOsImageSelection: allowOsImageSelection,
          allowedOsImages: allowOsImageSelection ? [...this.editAllowedOsImages] : [],
          taxCategory: this.editForm.taxCategory ?? 'standard',
          orderHandling: this.editForm.orderHandling ?? 'instant',
          // Always sent: an empty list clears the plan's articles.
          inventoryArticles: servicePlanInventoryArticlesForSubmit(this.editInventoryArticles),
          ...documentTermsFormToInput(this.editTermsForm),
          migrateExistingSubscriptions: this.editForm.migrateExistingSubscriptions === true,
          isActive: this.editForm.isActive,
          prices: catalogPricesPayload(this.editCurrencyPrices, this.planBaseCurrency('edit')),
          ...this.customerCloudPayload('edit', isNone),
          startRates: this.startRatesPayload('edit'),
        };

        this.savePlanMeterChanges(planId)
          .pipe(take(1))
          .subscribe((saved) => {
            if (saved) this.plansFacade.updateServicePlan(planId, dto);
          });
      });
    });
  }

  confirmDelete(): void {
    if (!this.planToDelete) return;

    this.plansFacade.deleteServicePlan(this.planToDelete.id);
  }

  /** Coerce providerConfigDefaults values to number where schema says number. */
  private coerceProviderConfigDefaults(defaults: Record<string, unknown> | undefined): Record<string, unknown> {
    if (!defaults || typeof defaults !== 'object') return {};

    const result: Record<string, unknown> = {};

    for (const [key, value] of Object.entries(defaults)) {
      if (this.isProvisioningConfigKey(key)) {
        continue;
      }

      if (key === 'env' && value && typeof value === 'object' && !Array.isArray(value)) {
        result[key] = value;

        continue;
      }

      if (key === 'allowedAddonIds' && Array.isArray(value)) {
        const ids = value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);

        if (ids.length > 0) result[key] = [...new Set(ids)];

        continue;
      }

      if (key === 'mandatoryAddonIds' && Array.isArray(value)) {
        const ids = value.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);

        if (ids.length > 0) result[key] = [...new Set(ids)];

        continue;
      }

      if (key === 'serverTypeByProvider' && value && typeof value === 'object' && !Array.isArray(value)) {
        const map: Record<string, string> = {};

        for (const [providerId, serverType] of Object.entries(value as Record<string, unknown>)) {
          const provider = typeof providerId === 'string' ? providerId.trim() : '';
          const typeId = typeof serverType === 'string' ? serverType.trim() : '';

          if (provider && typeId) {
            map[provider] = typeId;
          }
        }

        if (Object.keys(map).length > 0) {
          result[key] = map;
        }

        continue;
      }

      if (key === OS_IMAGE_BY_PROVIDER_KEY) {
        const map = normalizeOsImageByProvider(value);

        if (Object.keys(map).length > 0) {
          result[key] = map;
        }

        continue;
      }

      if (key === OS_IMAGE_CONFIG_KEY) {
        if (isValidOsImageId(value)) {
          result[key] = value.trim().toLowerCase();
        }

        continue;
      }

      if (key === 'geographyByProvider' && value && typeof value === 'object' && !Array.isArray(value)) {
        const map: Record<string, string> = {};

        for (const [providerId, geography] of Object.entries(value as Record<string, unknown>)) {
          const provider = typeof providerId === 'string' ? providerId.trim() : '';
          const geo = typeof geography === 'string' ? geography.trim() : '';

          if (provider && geo) {
            map[provider] = geo;
          }
        }

        if (Object.keys(map).length > 0) {
          result[key] = map;
        }

        continue;
      }

      if (value === undefined || value === null || value === '') continue;

      const num = Number(value);

      result[key] = Number.isNaN(num) ? value : num;
    }

    return result;
  }

  private buildProviderConfigDefaultsForSubmit(
    defaults: Record<string, unknown> | undefined,
    optionKeys: Set<string>,
    form: 'create' | 'edit',
  ): Record<string, unknown> {
    const result = this.coerceProviderConfigDefaults(defaults);
    const provisioningOptions = buildProvisioningOptionsFromKeys(optionKeys);

    if (provisioningOptions.length > 0) {
      result['provisioningOptions'] = provisioningOptions;
    }

    const allowProviderSelection =
      form === 'create'
        ? this.createForm.allowCustomerProviderSelection === true
        : this.editForm.allowCustomerProviderSelection === true;
    const planAllowed = form === 'create' ? this.createAllowedProviders : this.editAllowedProviders;
    const inheritedProviders =
      this.providersForPlanGeography(form).length > 0
        ? this.providersForPlanGeography(form)
        : this.currentServerTypeGroups.map((group) => group.providerId);
    // Only prune when we know the effective provider set; never wipe maps while catalogs are still loading.
    const keepProviders = new Set(
      planAllowed.length > 0 ? planAllowed : allowProviderSelection ? inheritedProviders : planAllowed,
    );

    if (result['serverTypeByProvider'] && typeof result['serverTypeByProvider'] === 'object') {
      const raw = result['serverTypeByProvider'] as Record<string, unknown>;
      const pruned: Record<string, string> = {};

      for (const [providerId, serverType] of Object.entries(raw)) {
        if (keepProviders.size > 0 && !keepProviders.has(providerId)) {
          continue;
        }

        if (typeof serverType === 'string' && serverType.trim()) {
          pruned[providerId] = serverType.trim();
        }
      }

      if (Object.keys(pruned).length > 0) {
        result['serverTypeByProvider'] = pruned;
      } else {
        delete result['serverTypeByProvider'];
      }
    }

    if (result['geographyByProvider'] && typeof result['geographyByProvider'] === 'object') {
      const raw = result['geographyByProvider'] as Record<string, unknown>;
      const pruned: Record<string, string> = {};

      for (const [providerId, geography] of Object.entries(raw)) {
        if (keepProviders.size > 0 && !keepProviders.has(providerId)) {
          continue;
        }

        if (typeof geography === 'string' && geography.trim()) {
          pruned[providerId] = geography.trim();
        }
      }

      if (Object.keys(pruned).length > 0) {
        result['geographyByProvider'] = pruned;
      } else {
        delete result['geographyByProvider'];
      }
    }

    return result;
  }

  private resetProductDefaultsCollapse(form: 'create' | 'edit'): void {
    if (form === 'create') {
      this.createProductDefaultsExpanded.set(false);
      document.getElementById('createProductDefaults')?.classList.remove('show');

      return;
    }

    this.editProductDefaultsExpanded.set(false);
    document.getElementById('editProductDefaults')?.classList.remove('show');
  }

  private resetCreateForm(): void {
    this.createForm = this.getDefaultCreateForm();
    this.createCurrencyPrices = [];
    this.startRates.create = emptyStartRatesForm();
    this.customerCloudPriceRows = { ...this.customerCloudPriceRows, create: [] };
    this.resetCreateAttachedMeters();
    this.createTermsForm = emptyDocumentTermsForm();
    this.createInventoryArticles = [];
    this.createProvisioningOptionKeys = new Set();
    this.createAllowedProviders = [];
    this.createAllowedOsImages = [];
    this.osImageCatalogs.reset();
    this.dnsZoneOffers.reset('create');
    this.planMeterAttachError = null;
  }

  private resetEditForm(): void {
    this.editForm = this.getDefaultEditForm();
    this.editTermsForm = emptyDocumentTermsForm();
    this.editInventoryArticles = [];
    this.editingPlan = null;
    this.editStaleCustomConfigIds = [];
    this.setEditAttachedMeters([]);
    this.editAllowedProviders = [];
    this.editAllowedOsImages = [];
    this.dnsZoneOffers.reset('edit');
    this.planMeterAttachError = null;
  }

  private registerModalCloseWatchers(): void {
    // The plan modals show no inline error: failed saves / deletes become error toasts (the modal stays open).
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
        // Plans without a service type have no DNS zones (the section is hidden for them).
        const pendingDnsZoneOffers = isNoneServiceTypeId(this.createForm.serviceTypeId)
          ? []
          : this.dnsZoneOffers.offers('create');

        this.notify.success($localize`:@@featureServicePlans-createdToast:Service plan created.`);
        this.resetCreateForm();
        this.paging.reload();
        this.flushPendingCreatePlanMeters(pendingMeters);
        this.flushPendingCreateDnsZoneOffers(pendingDnsZoneOffers);
      },
    });
    watchMutationModalClose({
      loading$: this.updating$,
      error$: this.mutationError$,
      open: this.editModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        const planId = this.editForm.id;
        const dnsZoneOffers = isNoneServiceTypeId(this.editingPlan?.serviceTypeId)
          ? null
          : this.dnsZoneOffers.editChanges();

        this.notify.success($localize`:@@featureServicePlans-savedToast:Service plan saved.`);
        this.resetEditForm();
        this.paging.reload();

        if (planId && dnsZoneOffers) {
          this.savePlanDnsZoneOffers(planId, dnsZoneOffers);
        }
      },
    });
    watchMutationModalClose({
      loading$: this.deleting$,
      error$: this.mutationError$,
      open: this.deleteConfirmModalOpen,
      destroyRef: this.destroyRef,
      onSuccess: () => {
        this.notify.success($localize`:@@featureServicePlans-deletedToast:Service plan deleted.`);
        this.planToDelete = null;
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

  return $localize`:@@featureServicePlans-loadFailed:Service plans could not be loaded.`;
}
