import { CommonModule, NgComponentOutlet } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  Input,
  OnChanges,
  OnInit,
  Output,
  EventEmitter,
  SimpleChanges,
  inject,
  signal,
  ChangeDetectionStrategy,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  AvailabilityService,
  ServicePlansFacade,
  ServicePlansService,
  ServiceTypesFacade,
  ServiceTypesService,
  isAddonCompatibleWithProvider,
  normalizeAllowedProviders,
  provisioningOptionKeyFromConfig,
  normalizeAllowedServerTypeIds,
  formatBillingProviderLocationLabel,
  providerLocationCatalogFromList,
  type AddonRequirement,
  type ChildAddonLink,
  type ScriptOrderField,
  type OrderProvisioningOption,
  type OsImage,
  type PlanAddonOptionDto,
  type PricingPreviewResponse,
  type ProviderDetail,
  type ProviderLocationCatalog,
  type ServicePlanResponse,
  type ServiceTypeResponse,
  type ServerType,
  isNoneServiceTypeId,
} from '@forepath/decabill/frontend/data-access-billing-console';
import {
  FpcAlertComponent,
  FpcBadgeComponent,
  FpcCheckPickerComponent,
  FpcCheckPickerMemo,
  FpcCheckPickerRowDirective,
  FpcFormCheckComponent,
  FpcLabelComponent,
  FpcFormControlComponent,
  FpcFormFieldComponent,
  FpcSpinnerComponent,
} from '@forepath/shared/frontend/ui-components';
import { combineLatest, filter, take } from 'rxjs';

import type { OfferFormLineItem } from '../admin-offers-page/admin-offer-form.util';
import { formatBillingMoney } from '../billing-format';
import {
  getBillingIntervalDurationLabel,
  getMeterAggregatorLabel,
  getProviderDisplayName,
} from '../billing-status-labels';
import { collectOfferPlanFields } from '../contributors/contributor-ui.registry';
import type { OfferPlanFieldsComponent } from '../contributors/contributor-ui.types';
import { FIRST_PARTY_CONTRIBUTOR_UI_MODULES } from '../contributors/first-party-contributor-ui.modules';
import { formatCustomerMeterPrice, formatCustomerPrice } from '../customer-price.util';
import {
  buildPricingTotalsSummary,
  type PricingTotalsLeadingRow,
  type PricingTotalsSummary,
} from '../pricing-totals-summary/pricing-totals.util';
import { addonPickerItems, pickById } from '../shared/addon-picker-items';
import { productConfigFieldsOfRequestedConfig } from '../subscriptions/cart-plan-prefill.util';

import { planAllowsCustomerCloud } from './customer-cloud-order.util';
import {
  orderAddonLockHint,
  resolveOrderAddonState,
  switchProvisioningOptionPicks,
  syncOrderAddonConfigs,
  visibleOrderAddonOptions,
} from './order-addon-state.util';
import {
  addonFitsAnyOrderOsImage,
  effectiveOrderOsImage,
  hasOrderOsImageFor,
  isOrderOsImageSelectionEnabled,
  resolveOrderOsImages,
  type OrderOsImageContext,
  type OrderOsImageResolution,
} from './order-os-image.util';
import { offeredRegions, selectableOrderProviders, serverTypesDependOnRegion } from './order-provider.util';
import {
  buildPlanOrderAddonConfigs,
  buildPlanOrderRequestedConfig,
  createDefaultIntegratedOrderConfig,
  isOrderAuthMethodSupported,
  orderStackReadsField,
  supportedOrderAuthMethod,
  type IntegratedOrderAuthMethod,
  type IntegratedOrderFormConfig,
} from './plan-order-requested-config.util';

@Component({
  selector: 'framework-plan-order-configurator',
  standalone: true,
  imports: [
    NgComponentOutlet,
    FpcCheckPickerComponent,
    FpcCheckPickerRowDirective,
    FpcLabelComponent,
    CommonModule,
    FormsModule,
    FpcAlertComponent,
    FpcBadgeComponent,
    FpcFormCheckComponent,
    FpcFormControlComponent,
    FpcFormFieldComponent,
    FpcSpinnerComponent,
  ],
  templateUrl: './plan-order-configurator.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './plan-order-configurator.component.scss',
})
export class PlanOrderConfiguratorComponent implements OnInit, OnChanges {
  readonly addonSearchPlaceholder = $localize`:@@featureSubscriptions-addonsSearch:Search add-ons`;
  readonly addonNoMatchesText = $localize`:@@featureSubscriptions-addonsNoMatches:No add-ons match your search`;
  readonly pickById = pickById;
  private readonly addonPickerMemo = new FpcCheckPickerMemo();

  addonPickerItems() {
    return this.addonPickerMemo.stable('items', addonPickerItems(this.visibleAddons()));
  }

  addonPickerSelectedIds(): string[] {
    return this.addonPickerMemo.stable(
      'selected',
      this.visibleAddons()
        .filter((addon) => this.isAddonSelected(addon.id))
        .map((addon) => addon.id),
    );
  }

  private readonly servicePlansFacade = inject(ServicePlansFacade);
  private readonly servicePlansService = inject(ServicePlansService);
  private readonly serviceTypesFacade = inject(ServiceTypesFacade);
  private readonly serviceTypesService = inject(ServiceTypesService);
  private readonly availabilityService = inject(AvailabilityService);
  private readonly cdr = inject(ChangeDetectorRef);

  @Input({ required: true }) prefix!: string;
  @Input({ required: true }) lineIndex!: number;
  @Input({ required: true }) line!: OfferFormLineItem;
  @Input({ required: true }) planId!: string;

  /** Customer of the offer (their contacts for domains). */
  @Input() customerUserId = '';

  private readonly offerPlanFields = collectOfferPlanFields(FIRST_PARTY_CONTRIBUTOR_UI_MODULES);
  /** Fields of plans that do not deliver a server (domains). */
  planFieldsComponent(): OfferPlanFieldsComponent | null {
    return this.offerPlanFields[this.selectedPlan()?.serviceKind ?? 'server'] ?? null;
  }

  readonly onPlanFieldsChange = (config: Record<string, unknown>): void => {
    this.line.requestedConfig = config;
    this.syncPricingPreview();
  };

  @Output() pricingUpdated = new EventEmitter<void>();

  readonly servicePlans = toSignal(this.servicePlansFacade.getServicePlans$(), {
    initialValue: [] as ServicePlanResponse[],
  });
  readonly providerDetails = toSignal(this.serviceTypesFacade.getProviderDetails$(), {
    initialValue: [] as ProviderDetail[],
  });
  readonly serviceTypes = toSignal(this.serviceTypesFacade.getServiceTypes$(), {
    initialValue: [] as ServiceTypeResponse[],
  });

  addons: PlanAddonOptionDto[] = [];
  /** Resolved selection (required addons included), in the persisted order. */
  addonIds = new Set<string>();
  /** Locked addons and what requires each of them (plan, provisioning option or a selected parent). */
  addonLocks = new Map<string, AddonRequirement[]>();
  addonConfigs: Record<string, Record<string, string>> = {};
  addonsLoading = false;
  /** The customer's own picks (locked addons are never picks, so releasing a parent drops them). */
  private addonPicks = new Set<string>();
  /** Optional children of the provisioning option to pre-select once the addon options are loaded. */
  private pendingProvisioningChildren: ChildAddonLink[] | null = null;
  /** A new line pre-selects the optional children of its initial provisioning option; a stored line keeps its picks. */
  private preselectInitialProvisioningChildren = true;

  provisioningProvider = '';
  provisioningServerType = '';
  serverTypeOptions: ServerType[] = [];
  serverTypesLoading = false;

  geographyFieldKey: 'region' | 'location' | null = null;
  locationOptions: string[] = [];
  provisioningLocation = '';
  locationCatalog: ProviderLocationCatalog = new Map();

  /** OS image catalog of the effective provider (empty for providers without OS images). */
  osImageCatalog: OsImage[] = [];
  osImageCatalogLoading = false;
  /** Chosen OS image ('' = preselection). */
  osImage = '';
  private osImageRequestId = 0;
  private osImageCatalogKey = '';
  readonly optionNoOsImageHint = $localize`:@@featureSubscriptions-optionNoOsImageHint:no compatible operating system with the selected add-ons`;

  provisioningOptions: OrderProvisioningOption[] = [];
  provisioningOptionKey = '';
  provisioningOptionsLoading = false;
  provisioningOptionsError = false;

  customOrderFields: ScriptOrderField[] = [];
  customEnv: Record<string, string> = {};
  customOrderFieldsLoading = false;
  customOrderFieldsError = false;

  integratedConfig: IntegratedOrderFormConfig = createDefaultIntegratedOrderConfig();
  authMethod = signal<IntegratedOrderFormConfig['authenticationMethod']>('users');

  readonly pricingPreview = signal<PricingPreviewResponse | null>(null);
  pricingLoading = false;

  readonly fieldDefaultPlaceholder = 'Uses a pre-configured default if left empty';
  readonly invalidAddonLabel = $localize`:@@featureSubscriptions-orderInvalidAddonLabel:Not available for the selected provider`;

  private provisioningRequestId = 0;
  private customFieldsRequestId = 0;
  private pricingRequestId = 0;
  private serverTypesRequestId = 0;
  /** What the server types were last requested for (null without a server type choice). */
  private loadedServerTypes: { planId: string; providerId: string; region: string | undefined } | null = null;
  private locationRequestId = 0;
  /** Custom env values of a stored line, applied once the order fields of its script are loaded. */
  private pendingCustomEnv: Record<string, string> | null = null;

  ngOnInit(): void {
    if (this.servicePlans().length === 0) {
      this.servicePlansFacade.loadServicePlans();
    }

    this.serviceTypesFacade.loadServiceTypes();
    this.serviceTypesFacade.loadProviderDetails();
    this.bootstrapFromLine();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['planId'] && !changes['planId'].firstChange) {
      this.bootstrapFromLine();
    }

    if (changes['line'] && !changes['line'].firstChange && !changes['planId']) {
      this.bootstrapFromLine();
    }
  }

  onPlanIdChange(): void {
    this.resetTransientState();
    this.syncPlanState();
  }

  /** Loads the plan's options and reconciles them with the current (reset or hydrated) state. */
  private syncPlanState(): void {
    if (!this.planFieldsComponent()) {
      this.syncProviderState();
      this.syncLocationState();
      this.syncServerTypeState();
      this.syncProvisioningOptions();
    }

    this.syncAddons();
    this.syncLineState();
    this.syncPricingPreview();
  }

  selectedPlan(): ServicePlanResponse | null {
    return this.servicePlans().find((plan) => plan.id === this.line.planId.trim()) ?? null;
  }

  hasProviderSelection(): boolean {
    return this.selectedPlan()?.allowCustomerProviderSelection === true;
  }

  providerOptions(): string[] {
    const plan = this.selectedPlan();

    if (!plan?.allowCustomerProviderSelection) {
      return [];
    }

    return this.resolveSelectableProviders(plan);
  }

  durationLabel(value: number, type: string): string {
    return getBillingIntervalDurationLabel(value, type);
  }

  providerLabel(providerId: string): string {
    return getProviderDisplayName(providerId, this.providerDetails());
  }

  hasInfrastructureSection(): boolean {
    const plan = this.selectedPlan();

    if (!plan || this.planFieldsComponent()) {
      return false;
    }

    if (this.hasProviderSelection()) {
      return true;
    }

    if (plan.allowCustomerServerTypeSelection && normalizeAllowedServerTypeIds(plan.allowedServerTypes).length > 0) {
      return true;
    }

    return plan.allowCustomerLocationSelection;
  }

  hasConfigurationSection(): boolean {
    if (!this.line.planId.trim() || this.planFieldsComponent()) {
      return false;
    }

    if (this.showOsImagePicker()) {
      return true;
    }

    if (this.provisioningOptionsLoading || this.provisioningOptionsError) {
      return true;
    }

    if (this.provisioningOptions.length === 0) {
      return this.selectedAddonsWithConfigFields().length > 0;
    }

    if (this.showProvisioningPicker()) {
      return true;
    }

    if (this.showCustomConfiguration()) {
      return this.customOrderFieldsLoading || this.customOrderFieldsError || this.customOrderFields.length > 0;
    }

    return this.showIntegratedConfiguration();
  }

  showProvisioningPicker(): boolean {
    return this.provisioningOptions.length > 1;
  }

  showCustomConfiguration(): boolean {
    return this.getSelectedProvisioningOption()?.type === 'custom';
  }

  showIntegratedConfiguration(): boolean {
    return this.getSelectedProvisioningOption()?.type === 'integrated';
  }

  showNoProvisioningConfiguration(): boolean {
    return this.getSelectedProvisioningOption()?.type === 'none';
  }

  getSelectedProvisioningOption(): OrderProvisioningOption | null {
    return this.provisioningOptions.find((option) => option.optionKey === this.provisioningOptionKey) ?? null;
  }

  isAddonSelected(addonId: string): boolean {
    return this.addonIds.has(addonId);
  }

  /** Options to show: options only orderable as children appear while something requires them (locked). */
  visibleAddons(): PlanAddonOptionDto[] {
    return visibleOrderAddonOptions(this.addons, this.addonIds);
  }

  /** Required by the plan, the provisioning option or a selected parent addon: cannot be deselected. */
  isAddonLocked(addonId: string): boolean {
    return this.addonLocks.has(addonId);
  }

  /** "Required by ..." for addons locked by a parent addon or the provisioning option (null for plan-mandatory). */
  addonLockHint(addonId: string): string | null {
    return orderAddonLockHint(this.addonLocks.get(addonId), this.addons);
  }

  isAddonInvalid(addonId: string): boolean {
    const addon = this.addons.find((entry) => entry.id === addonId);

    if (!addon || !this.isAddonSelected(addonId)) {
      return false;
    }

    // Without provider selection the plan's effective provider applies (not "no provider", which would wrongly flag
    // every provider-restricted add-on).
    const plan = this.selectedPlan();
    const provider = this.hasProviderSelection()
      ? this.provisioningProvider
      : ((plan ? this.resolveOrderProviderId(plan, this.serviceTypes()) : null) ?? '');

    return !isAddonCompatibleWithProvider(addon, provider);
  }

  toggleAddon(addonId: string, checked: boolean): void {
    if (!checked && this.isAddonLocked(addonId)) {
      return;
    }

    const addon = this.addons.find((entry) => entry.id === addonId);

    if (checked && addon && this.isAddonOsIncompatible(addon)) {
      return;
    }

    if (checked) {
      this.addonPicks.add(addonId);
      this.resolveAddonSelection([addonId]);
    } else {
      this.addonPicks.delete(addonId);
      this.resolveAddonSelection();
    }

    this.syncLineState();
    this.syncPricingPreview();
  }

  getAddonConfigValue(addonId: string, key: string): string {
    return this.addonConfigs[addonId]?.[key] ?? '';
  }

  setAddonConfigValue(addonId: string, key: string, value: string): void {
    this.addonConfigs = {
      ...this.addonConfigs,
      [addonId]: {
        ...(this.addonConfigs[addonId] ?? {}),
        [key]: value,
      },
    };
    this.syncLineState();
  }

  selectedAddonsWithConfigFields(): PlanAddonOptionDto[] {
    return this.addons.filter((addon) => this.isAddonSelected(addon.id) && (addon.orderFields?.length ?? 0) > 0);
  }

  onProviderChange(): void {
    const plan = this.selectedPlan();
    const willReloadServerTypes =
      plan?.allowCustomerServerTypeSelection === true &&
      normalizeAllowedServerTypeIds(plan.allowedServerTypes).length > 0;

    this.syncLocationState();
    this.syncServerTypeState();

    if (!willReloadServerTypes) {
      this.syncPricingPreview();
    }

    this.syncLineState();
  }

  onServerTypeChange(): void {
    this.syncLineState();
    this.syncPricingPreview();
  }

  onLocationChange(): void {
    this.syncLineState();

    // Reloaded server types refresh the price themselves.
    if (!this.syncServerTypesRegion()) {
      this.syncPricingPreview();
    }
  }

  /** Region the server types are loaded for; undefined when they do not depend on it. */
  private serverTypeRegion(plan: ServicePlanResponse, providerId: string | null): string | undefined {
    const provider = this.providerDetails().find((entry) => entry.id === providerId);

    return plan.allowCustomerLocationSelection && serverTypesDependOnRegion(plan, provider)
      ? this.provisioningLocation.trim() || undefined
      : undefined;
  }

  /** Reloads loaded server types when their region changed; returns whether it did. */
  private syncServerTypesRegion(): boolean {
    const plan = this.selectedPlan();
    const loaded = this.loadedServerTypes;

    if (!plan || loaded?.planId !== plan.id) {
      return false;
    }

    if (this.serverTypeRegion(plan, loaded.providerId) === loaded.region) {
      return false;
    }

    this.syncServerTypeState();

    return true;
  }

  onProvisioningOptionKeyChange(optionKey: string): void {
    const previous = this.getSelectedProvisioningOption();

    this.provisioningOptionKey = optionKey;
    const option = this.provisioningOptions.find((entry) => entry.optionKey === optionKey);

    if (option) {
      this.applyProvisioningOption(option);
    }

    this.switchProvisioningChildren(previous?.childAddons, option?.childAddons);

    this.syncLineState();
    this.syncPricingPreview();
  }

  /** Catalog, architecture, region, plan and provider of the line (no option / addons). */
  private osImageBaseContext(): Omit<OrderOsImageContext, 'option' | 'addons'> {
    const plan = this.selectedPlan();
    const providerId = plan ? this.resolveOrderProviderId(plan, this.serviceTypes()) : null;
    const defaults = plan?.providerConfigDefaults ?? {};
    const serverTypeId = this.provisioningServerType.trim() || this.resolvePlanDefaultServerType(defaults, providerId);
    const region =
      this.provisioningLocation.trim() ||
      this.resolvePlanDefaultGeography(defaults, providerId, this.geographyFieldKey ?? 'location');

    return {
      catalog: this.osImageCatalog,
      architecture: this.serverTypeOptions.find((entry) => entry.id === serverTypeId)?.architecture ?? null,
      region: region || null,
      plan,
      providerId,
    };
  }

  private osImageAddons(): PlanAddonOptionDto[] {
    return this.addons.filter((addon) => this.isAddonSelected(addon.id) && !this.isAddonInvalid(addon.id));
  }

  osImageResolution(): OrderOsImageResolution {
    return resolveOrderOsImages({
      ...this.osImageBaseContext(),
      option: this.getSelectedProvisioningOption(),
      addons: this.osImageAddons(),
    });
  }

  effectiveOsImage(): string {
    return effectiveOrderOsImage(this.osImageResolution(), this.osImage);
  }

  /** The plan lets customers choose and the provider offers images. */
  showOsImagePicker(): boolean {
    return (
      isOrderOsImageSelectionEnabled(this.selectedPlan()) &&
      (this.osImageCatalogLoading || this.osImageCatalog.length > 0)
    );
  }

  osImageUnavailable(): boolean {
    return (
      !this.osImageCatalogLoading && this.osImageCatalog.length > 0 && this.osImageResolution().selectable.length === 0
    );
  }

  isProvisioningOptionOsIncompatible(option: OrderProvisioningOption): boolean {
    return !hasOrderOsImageFor({ ...this.osImageBaseContext(), addons: this.osImageAddons() }, option);
  }

  isAddonOsIncompatible(addon: PlanAddonOptionDto): boolean {
    if (this.isAddonSelected(addon.id)) {
      return false;
    }

    return !addonFitsAnyOrderOsImage(this.osImageBaseContext(), this.provisioningOptions, addon);
  }

  onOsImageChange(imageId: string): void {
    this.osImage = imageId ?? '';
    this.syncLineState();
  }

  /** Loads the image catalog of the effective provider; unchanged plan + provider keep the loaded catalog. */
  private syncOsImageCatalog(): void {
    const plan = this.selectedPlan();
    const providerId =
      plan?.serviceTypeId && !isNoneServiceTypeId(plan.serviceTypeId)
        ? this.resolveOrderProviderId(plan, this.serviceTypes())
        : null;
    // Without customer server type selection the server type is fixed: the catalog is filtered by its architecture.
    const fixedServerType =
      plan && providerId && plan.allowCustomerServerTypeSelection !== true
        ? this.resolvePlanDefaultServerType(plan.providerConfigDefaults ?? {}, providerId)
        : '';
    const key = plan && providerId ? `${plan.id}|${providerId}|${fixedServerType}` : '';

    if (key === this.osImageCatalogKey) {
      return;
    }

    const requestId = ++this.osImageRequestId;

    this.osImageCatalogKey = key;
    this.osImageCatalog = [];

    if (!plan || !providerId) {
      this.osImageCatalogLoading = false;

      return;
    }

    this.osImageCatalogLoading = true;
    this.serviceTypesService
      .getProviderOsImages(providerId, plan.serviceTypeId ?? undefined, { serverType: fixedServerType || null })
      .subscribe({
        next: (images) => {
          if (requestId !== this.osImageRequestId) return;

          this.osImageCatalog = images;
          this.osImageCatalogLoading = false;
          this.syncLineState();
          this.cdr.detectChanges();
        },
        error: () => {
          if (requestId !== this.osImageRequestId) return;

          this.osImageCatalog = [];
          this.osImageCatalogLoading = false;
          this.syncLineState();
          this.cdr.detectChanges();
        },
      });
  }

  onIntegratedFieldChange(): void {
    this.syncLineState();
    this.syncPricingPreview();
  }

  /** Whether the selected integrated stack reads the product field (declared by the stack). */
  stackReads(field: string): boolean {
    return orderStackReadsField(this.integratedConfig, field);
  }

  /** Whether the selected integrated stack supports the authentication method (declared by the stack). */
  stackSupportsAuthMethod(method: IntegratedOrderAuthMethod): boolean {
    return isOrderAuthMethodSupported(this.integratedConfig, method);
  }

  onAuthMethodChange(value: IntegratedOrderFormConfig['authenticationMethod']): void {
    this.integratedConfig = { ...this.integratedConfig, authenticationMethod: value };
    this.authMethod.set(value);
    this.syncLineState();
  }

  onGitSetupModeChange(value: 'clone' | 'empty'): void {
    this.integratedConfig = {
      ...this.integratedConfig,
      git: { ...this.integratedConfig.git, setupMode: value },
    };
    this.syncLineState();
  }

  isGitCloneMode(): boolean {
    return (this.integratedConfig.git.setupMode ?? 'clone') === 'clone';
  }

  isSecretOrderField(field: ScriptOrderField): boolean {
    const key = field.key.toLowerCase();

    return key.includes('password') || key.includes('secret') || key.includes('token');
  }

  showFieldDescription(field: ScriptOrderField): boolean {
    const description = field.description?.trim();

    if (!description) {
      return false;
    }

    return description.toLowerCase() !== field.label.trim().toLowerCase();
  }

  /** Money in the currency of its response (EUR when missing). */
  formatCurrencyAmount(amount: number | null | undefined, currency?: string | null): string {
    return formatBillingMoney(amount, currency);
  }

  /** Addon period price in the addon's currency (a hint when it has no price in the customer currency). */
  formatAddonPrice(addon: { periodPrice: number | null; currency?: string; priceUnavailable?: boolean }): string {
    return formatCustomerPrice(addon.periodPrice, addon.currency, { unavailable: addon.priceUnavailable });
  }

  /** Currency of the pricing preview (EUR when missing). */
  pricingCurrency(): string | undefined {
    return this.pricingPreview()?.currency;
  }

  pricingLeadingRows(): PricingTotalsLeadingRow[] {
    const pricing = this.pricingPreview();

    if (!pricing) {
      return [];
    }

    const rows: PricingTotalsLeadingRow[] = [
      {
        label: $localize`:@@featureSubscriptions-productBase:Product total (net)`,
        amount: pricing.totalPrice,
        strong: true,
        borderBottom: true,
      },
    ];

    for (const addonLine of pricing.addonLines ?? []) {
      rows.push({
        label: addonLine.name,
        amount: addonLine.periodPrice,
        unavailable: addonLine.unavailable === true,
        invalid: addonLine.invalid === true,
        invalidLabel: addonLine.invalid === true ? this.invalidAddonLabel : undefined,
      });
    }

    if ((pricing.addonLines?.length ?? 0) > 0) {
      rows.push({
        label: $localize`:@@featureSubscriptions-addonsTotal:Add-ons total`,
        amount: pricing.addonsTotal ?? 0,
        strong: true,
        borderBottom: true,
      });
    }

    return rows;
  }

  pricingTotalsSummary(): PricingTotalsSummary | null {
    const pricing = this.pricingPreview();

    if (!pricing) {
      return null;
    }

    return buildPricingTotalsSummary({
      net: Number(pricing.grandTotal ?? pricing.totalPrice),
      tax: Number(pricing.taxTotal),
      taxRate: Number(pricing.taxRate),
      gross: Number(pricing.totalGross),
    });
  }

  formatServerTypeOptionLabel(st: ServerType): string {
    const price =
      st.priceMonthly != null && Number.isFinite(st.priceMonthly)
        ? ` - ${this.formatCurrencyAmount(st.priceMonthly, st.currency)}`
        : '';

    return `${st.name}${price}`;
  }

  formatLocationLabel(slug: string): string {
    return formatBillingProviderLocationLabel(slug, this.locationCatalog);
  }

  meterAggregatorLabel(aggregator: string): string {
    return getMeterAggregatorLabel(aggregator);
  }

  formatMeterPrice(meter: {
    effectiveUnitPriceNet: number | null;
    unitLabel?: string | null;
    currency?: string | null;
    priceUnavailable?: boolean;
  }): string {
    return formatCustomerMeterPrice(meter);
  }

  fieldId(suffix: string): string {
    return `${this.prefix}PlanOrder${this.lineIndex}${suffix}`;
  }

  private bootstrapFromLine(): void {
    const planId = this.planId.trim();

    if (!planId) {
      this.resetTransientState();

      return;
    }

    // A new plan or line: start from the stored line (add-ons, provisioning choice, env), not from an empty
    // state; the sync steps keep stored values that are still valid for the plan.
    this.resetTransientState();
    this.hydrateFromLine();
    this.syncPlanState();
  }

  private hydrateFromLine(): void {
    this.addonIds = new Set(this.line.addonIds ?? []);
    this.addonPicks = new Set(this.line.addonIds ?? []);
    this.addonLocks = new Map();
    this.pendingProvisioningChildren = null;
    this.preselectInitialProvisioningChildren = (this.line.addonIds?.length ?? 0) === 0;
    this.addonConfigs = structuredClone(this.line.addonConfigs ?? {});

    const config = this.line.requestedConfig ?? {};
    const service = config['service'];

    if (service === 'custom') {
      this.integratedConfig = { ...createDefaultIntegratedOrderConfig(), service: 'custom' };
      const env = config['env'];

      if (env && typeof env === 'object' && !Array.isArray(env)) {
        this.pendingCustomEnv = Object.fromEntries(
          Object.entries(env as Record<string, unknown>).map(([key, value]) => [key, String(value ?? '')]),
        );
      }
    } else if (service === 'none') {
      this.integratedConfig = { ...createDefaultIntegratedOrderConfig(), service: 'none' };
    } else if (typeof service === 'string' && service.trim()) {
      // Integrated stack: product fields and auth methods follow once the provisioning options are loaded.
      this.integratedConfig = this.mergeIntegratedConfigFromSnapshot(config);
    } else {
      this.integratedConfig = createDefaultIntegratedOrderConfig();
    }

    this.authMethod.set(this.integratedConfig.authenticationMethod);
    this.provisioningProvider = typeof config['provider'] === 'string' ? config['provider'] : '';
    this.provisioningServerType = typeof config['serverType'] === 'string' ? config['serverType'] : '';

    if (typeof config['region'] === 'string' && config['region'].trim()) {
      this.geographyFieldKey = 'region';
      this.provisioningLocation = config['region'];
    } else if (typeof config['location'] === 'string' && config['location'].trim()) {
      this.geographyFieldKey = 'location';
      this.provisioningLocation = config['location'];
    }

    this.osImage = typeof config['osImage'] === 'string' ? config['osImage'] : '';

    // Stored lines carry the server's snapshot (`service` / `scriptId`), not always the option key.
    this.provisioningOptionKey = provisioningOptionKeyFromConfig(config);
  }

  private mergeIntegratedConfigFromSnapshot(config: Record<string, unknown>): IntegratedOrderFormConfig {
    const defaults = createDefaultIntegratedOrderConfig();
    const smtp = config['smtp'];
    const oidc = config['oidc'];
    const saml = config['saml'];
    const git = config['git'];

    return {
      ...defaults,
      service: config['service'] as IntegratedOrderFormConfig['service'],
      // The fields the line was stored with, until the provisioning option loads what the stack declares.
      productConfigFields: productConfigFieldsOfRequestedConfig(config),
      authenticationMethod:
        (config['authenticationMethod'] as IntegratedOrderFormConfig['authenticationMethod']) ??
        defaults.authenticationMethod,
      staticApiKey: typeof config['staticApiKey'] === 'string' ? config['staticApiKey'] : defaults.staticApiKey,
      disableSignup: config['disableSignup'] === true,
      smtp:
        smtp && typeof smtp === 'object' && !Array.isArray(smtp)
          ? { ...defaults.smtp, ...(smtp as Partial<IntegratedOrderFormConfig['smtp']>) }
          : defaults.smtp,
      oidc:
        oidc && typeof oidc === 'object' && !Array.isArray(oidc)
          ? { ...defaults.oidc, ...(oidc as Partial<IntegratedOrderFormConfig['oidc']>) }
          : defaults.oidc,
      saml:
        saml && typeof saml === 'object' && !Array.isArray(saml)
          ? { ...defaults.saml, ...(saml as Partial<IntegratedOrderFormConfig['saml']>) }
          : defaults.saml,
      hetznerApiToken:
        typeof config['hetznerApiToken'] === 'string' ? config['hetznerApiToken'] : defaults.hetznerApiToken,
      digitaloceanApiToken:
        typeof config['digitaloceanApiToken'] === 'string'
          ? config['digitaloceanApiToken']
          : defaults.digitaloceanApiToken,
      git:
        git && typeof git === 'object' && !Array.isArray(git)
          ? { ...defaults.git, ...(git as Partial<IntegratedOrderFormConfig['git']>) }
          : defaults.git,
    };
  }

  private resetTransientState(): void {
    this.addons = [];
    this.addonIds = new Set();
    this.addonPicks = new Set();
    this.addonLocks = new Map();
    this.pendingProvisioningChildren = null;
    this.addonConfigs = {};
    this.addonsLoading = false;
    this.provisioningProvider = '';
    this.provisioningServerType = '';
    this.serverTypeOptions = [];
    this.serverTypesLoading = false;
    this.geographyFieldKey = null;
    this.locationOptions = [];
    this.provisioningLocation = '';
    this.locationCatalog = new Map();
    this.provisioningOptions = [];
    this.provisioningOptionKey = '';
    this.provisioningOptionsLoading = false;
    this.provisioningOptionsError = false;
    this.osImageCatalog = [];
    this.osImageCatalogLoading = false;
    this.osImage = '';
    this.osImageCatalogKey = '';
    this.osImageRequestId++;
    this.customOrderFields = [];
    this.customEnv = {};
    this.pendingCustomEnv = null;
    this.customOrderFieldsLoading = false;
    this.customOrderFieldsError = false;
    this.integratedConfig = createDefaultIntegratedOrderConfig();
    this.authMethod.set('users');
    this.setPricingPreview(null);
    this.pricingLoading = false;
  }

  private setPricingPreview(value: PricingPreviewResponse | null): void {
    this.pricingPreview.set(value);
    this.pricingUpdated.emit();
  }

  private syncLineState(): void {
    this.line.addonIds = [...this.addonIds];
    this.line.addonConfigs = buildPlanOrderAddonConfigs(this.addonIds, this.addons, this.addonConfigs) ?? {};

    if (this.planFieldsComponent()) return;

    this.line.requestedConfig = buildPlanOrderRequestedConfig({
      integrated: this.integratedConfig,
      customOrderFields: this.customOrderFields,
      customEnv: this.customEnv,
      provisioningOptionKey: this.provisioningOptionKey,
      showProvisioningPicker: this.showProvisioningPicker(),
      provisioningProvider: this.provisioningProvider,
      hasProviderSelection: this.hasProviderSelection(),
      geographyFieldKey: this.geographyFieldKey,
      provisioningLocation: this.provisioningLocation,
      provisioningServerType: this.provisioningServerType,
      osImage: isOrderOsImageSelectionEnabled(this.selectedPlan()) ? this.effectiveOsImage() : null,
    });
  }

  private syncAddons(): void {
    const planId = this.line.planId.trim();

    this.addons = [];

    if (!planId) {
      this.addonsLoading = false;

      return;
    }

    this.addonsLoading = true;
    this.servicePlansService
      .getOrderAddons(planId)
      .pipe(take(1))
      .subscribe({
        next: (addons) => {
          if (planId !== this.line.planId.trim()) {
            return;
          }

          this.addons = addons.map((addon) => ({
            ...addon,
            orderFields: addon.orderFields ?? [],
            mandatory: addon.mandatory === true,
            compatibleProviders: addon.compatibleProviders ?? [],
          }));
          this.addonsLoading = false;
          this.resolveAddonSelection();
          this.syncLineState();
          this.syncPricingPreview();
          this.cdr.detectChanges();
        },
        error: () => {
          if (planId !== this.line.planId.trim()) {
            return;
          }

          this.addons = [];
          this.addonsLoading = false;
          this.cdr.detectChanges();
        },
      });
  }

  private syncProvisioningOptions(): void {
    const planId = this.line.planId.trim();
    const requestId = ++this.provisioningRequestId;

    this.provisioningOptions = [];
    this.customOrderFields = [];
    this.customEnv = {};
    this.customOrderFieldsLoading = false;
    this.customOrderFieldsError = false;
    this.provisioningOptionsError = false;

    if (!planId) {
      this.provisioningOptionsLoading = false;

      return;
    }

    this.provisioningOptionsLoading = true;

    this.servicePlansService.getOrderProvisioningOptions(planId).subscribe({
      next: (options) => {
        if (requestId !== this.provisioningRequestId) {
          return;
        }

        this.provisioningOptions = options;
        this.provisioningOptionsLoading = false;
        this.provisioningOptionsError = false;

        if (options.length > 0) {
          const existing = options.find((option) => option.optionKey === this.provisioningOptionKey);
          const selected = existing ?? options[0];

          this.provisioningOptionKey = selected.optionKey;
          this.applyProvisioningOption(selected);

          if (!existing && this.preselectInitialProvisioningChildren) {
            this.switchProvisioningChildren(undefined, selected.childAddons);
          } else {
            this.resolveAddonSelection();
          }
        }

        this.syncLineState();
        this.syncPricingPreview();
        this.cdr.detectChanges();
      },
      error: () => {
        if (requestId !== this.provisioningRequestId) {
          return;
        }

        this.provisioningOptionsLoading = false;
        this.provisioningOptionsError = true;
        this.cdr.detectChanges();
      },
    });
  }

  /**
   * Resolves the addon selection from the customer's picks: required addons are added and locked, children of
   * newly ticked addons are selected, released children are dropped and order fields of new addons start empty.
   * Waits for the addon options (the picks stay untouched until then).
   */
  private resolveAddonSelection(newlyChecked?: string[]): void {
    if (this.addonsLoading || this.addons.length === 0) {
      return;
    }

    if (this.pendingProvisioningChildren) {
      this.addonPicks = switchProvisioningOptionPicks(
        this.addonPicks,
        undefined,
        this.pendingProvisioningChildren,
        this.addons,
      );
      this.pendingProvisioningChildren = null;
    }

    const state = resolveOrderAddonState({
      picks: this.addonPicks,
      options: this.addons,
      provisioningChildAddons: this.getSelectedProvisioningOption()?.childAddons,
      newlyChecked,
    });

    this.addonPicks = state.picks;
    this.addonLocks = state.locked;
    this.addonIds = new Set(state.addonIds);
    this.addonConfigs = syncOrderAddonConfigs(state.addonIds, this.addons, this.addonConfigs);
  }

  /** Releases the previous option's children and pre-selects the optional children of the next option. */
  private switchProvisioningChildren(previous: ChildAddonLink[] | undefined, next: ChildAddonLink[] | undefined): void {
    if (this.addonsLoading || this.addons.length === 0) {
      for (const link of previous ?? []) {
        this.addonPicks.delete(link.addonId);
      }

      this.pendingProvisioningChildren = next ?? null;

      return;
    }

    this.pendingProvisioningChildren = null;
    this.addonPicks = switchProvisioningOptionPicks(this.addonPicks, previous, next, this.addons);
    this.resolveAddonSelection();
  }

  private applyProvisioningOption(option: OrderProvisioningOption): void {
    if (option.type === 'none') {
      this.integratedConfig = { ...this.integratedConfig, service: 'none' };
      this.customOrderFields = [];
      this.customEnv = {};

      return;
    }

    if (option.type === 'custom' && option.scriptId?.trim()) {
      this.integratedConfig = { ...this.integratedConfig, service: 'custom' };
      this.loadCustomOrderFields(option.scriptId.trim());

      return;
    }

    if (option.type === 'integrated' && option.service) {
      // What the stack reads comes from the option (declared by the stack, e.g. manager: api-key and oidc only).
      const stack = {
        productConfigFields: [...(option.productConfigFields ?? [])],
        authenticationMethods: [...(option.authenticationMethods ?? [])],
      };
      const authenticationMethod = supportedOrderAuthMethod(stack, this.integratedConfig.authenticationMethod);

      this.integratedConfig = {
        ...this.integratedConfig,
        ...stack,
        service: option.service,
        authenticationMethod,
      };
      this.authMethod.set(authenticationMethod);

      this.customOrderFields = [];
      this.customEnv = {};
    }
  }

  private loadCustomOrderFields(configId: string): void {
    const planId = this.line.planId.trim();

    if (!planId) {
      return;
    }

    const requestId = ++this.customFieldsRequestId;
    // Stored values of a hydrated line are applied once (switching the option later starts empty).
    const seedEnv = this.pendingCustomEnv ?? {};

    this.pendingCustomEnv = null;
    this.customOrderFields = [];
    this.customEnv = {};
    this.customOrderFieldsLoading = true;
    this.customOrderFieldsError = false;

    this.servicePlansService.getScriptOrderFields(planId, configId).subscribe({
      next: (fields) => {
        if (requestId !== this.customFieldsRequestId) {
          return;
        }

        this.customOrderFields = fields;
        this.customEnv = Object.fromEntries(fields.map((field) => [field.key, seedEnv[field.key] ?? '']));
        this.customOrderFieldsLoading = false;
        this.customOrderFieldsError = false;
        this.syncLineState();
        this.cdr.detectChanges();
      },
      error: () => {
        if (requestId !== this.customFieldsRequestId) {
          return;
        }

        this.customOrderFields = [];
        this.customOrderFieldsLoading = false;
        this.customOrderFieldsError = true;
        this.cdr.detectChanges();
      },
    });
  }

  private syncProviderState(): void {
    const plan = this.selectedPlan();

    if (!plan?.allowCustomerProviderSelection) {
      this.provisioningProvider = '';

      return;
    }

    const allowed = this.resolveSelectableProviders(plan);

    if (allowed.length === 0) {
      this.provisioningProvider = '';

      return;
    }

    if (!allowed.includes(this.provisioningProvider.trim())) {
      this.provisioningProvider = allowed[0];
    }
  }

  private syncLocationState(): void {
    const planId = this.planId.trim();

    if (!planId) {
      return;
    }

    const requestId = ++this.locationRequestId;

    combineLatest([
      this.servicePlansFacade.getServicePlans$(),
      this.serviceTypesFacade.getServiceTypes$(),
      this.serviceTypesFacade.getProviderDetails$(),
      this.serviceTypesFacade.getServiceTypesLoading$(),
      this.serviceTypesFacade.getProviderDetailsLoading$(),
    ])
      .pipe(
        filter(
          ([, , , serviceTypesLoading, providerDetailsLoading]) => !serviceTypesLoading && !providerDetailsLoading,
        ),
        take(1),
      )
      .subscribe(([plans, serviceTypes, providerDetails]) => {
        if (requestId !== this.locationRequestId || planId !== this.planId.trim()) {
          return;
        }

        this.syncProviderState();

        const plan = plans.find((entry) => entry.id === planId);

        if (!plan) {
          this.geographyFieldKey = null;
          this.locationOptions = [];
          this.provisioningLocation = '';
          this.cdr.detectChanges();

          return;
        }

        const providerId = this.resolveOrderProviderId(plan, serviceTypes ?? []);
        const resolved = this.resolveOrderGeography(plan, serviceTypes ?? [], providerDetails ?? [], providerId);

        if (!resolved) {
          this.geographyFieldKey = null;
          this.locationOptions = [];
          this.provisioningLocation = '';
          this.cdr.detectChanges();

          return;
        }

        this.geographyFieldKey = resolved.field;
        this.locationOptions = resolved.options;

        if (!resolved.options.includes(this.provisioningLocation.trim())) {
          const defaults = plan.providerConfigDefaults ?? {};
          const fromPlan = this.resolvePlanDefaultGeography(defaults, providerId, resolved.field);

          this.provisioningLocation = resolved.options.includes(fromPlan) ? fromPlan : (resolved.options[0] ?? '');
        }

        if (providerId) {
          this.serviceTypesService.getProviderLocations(providerId, plan.serviceTypeId ?? undefined).subscribe({
            next: (locations) => {
              if (requestId !== this.locationRequestId) {
                return;
              }

              this.locationCatalog = providerLocationCatalogFromList(locations);

              // The customer's own cloud account (chosen later) may offer other regions than the platform's.
              if (!planAllowsCustomerCloud(plan)) {
                this.locationOptions = offeredRegions(resolved.options, this.locationCatalog.keys());

                if (!this.locationOptions.includes(this.provisioningLocation.trim())) {
                  this.provisioningLocation = this.locationOptions[0] ?? '';
                  this.onLocationChange();
                }
              }

              this.cdr.detectChanges();
            },
            error: () => {
              if (requestId !== this.locationRequestId) {
                return;
              }

              this.locationCatalog = new Map();
              this.cdr.detectChanges();
            },
          });
        }

        this.syncLineState();
        // The region can arrive after the server types were requested.
        this.syncServerTypesRegion();
        this.cdr.detectChanges();
      });
  }

  private syncServerTypeState(): void {
    const requestId = ++this.serverTypesRequestId;
    const planId = this.line.planId.trim();

    this.serverTypeOptions = [];
    this.serverTypesLoading = false;
    this.loadedServerTypes = null;

    if (!planId) {
      this.provisioningServerType = '';

      return;
    }

    combineLatest([
      this.servicePlansFacade.getServicePlans$(),
      this.serviceTypesFacade.getServiceTypes$(),
      this.serviceTypesFacade.getServiceTypesLoading$(),
    ])
      .pipe(
        filter(([, , serviceTypesLoading]) => !serviceTypesLoading),
        take(1),
      )
      .subscribe(([plans, serviceTypes]) => {
        if (requestId !== this.serverTypesRequestId || planId !== this.planId.trim()) {
          return;
        }

        this.syncProviderState();
        this.syncOsImageCatalog();

        const plan = plans.find((entry) => entry.id === planId);

        if (
          !plan?.allowCustomerServerTypeSelection ||
          normalizeAllowedServerTypeIds(plan.allowedServerTypes).length === 0
        ) {
          this.provisioningServerType = '';

          return;
        }

        const providerId = this.resolveOrderProviderId(plan, serviceTypes ?? []);

        if (!providerId) {
          return;
        }

        this.serverTypesLoading = true;
        const allowed = new Set(normalizeAllowedServerTypeIds(plan.allowedServerTypes));
        const region = this.serverTypeRegion(plan, providerId);

        this.loadedServerTypes = { planId, providerId, region };
        this.serviceTypesService
          .getProviderServerTypes(providerId, plan.serviceTypeId ?? undefined, plan.id, region)
          .subscribe({
            next: (types) => {
              if (requestId !== this.serverTypesRequestId) {
                return;
              }

              this.serverTypeOptions = types.filter((entry) => allowed.has(entry.id));
              const defaults = plan.providerConfigDefaults ?? {};
              const fromPlan = this.resolvePlanDefaultServerType(defaults, providerId);
              const options = this.serverTypeOptions.map((entry) => entry.id);

              if (!options.includes(this.provisioningServerType.trim())) {
                this.provisioningServerType = options.includes(fromPlan) ? fromPlan : (options[0] ?? '');
              }

              this.serverTypesLoading = false;
              this.syncLineState();
              this.syncPricingPreview();
              this.cdr.detectChanges();
            },
            error: () => {
              if (requestId !== this.serverTypesRequestId) {
                return;
              }

              this.serverTypeOptions = [];
              this.provisioningServerType = '';
              this.serverTypesLoading = false;
              this.syncLineState();
              this.syncPricingPreview();
              this.cdr.detectChanges();
            },
          });
      });
  }

  /** Re-prices the line (e.g. after its customer cloud flag changed in the offer line editor). */
  refreshPricing(): void {
    const provider = this.provisioningProvider;

    this.syncProviderState();

    if (provider !== this.provisioningProvider) {
      this.onProviderChange();

      return;
    }

    this.syncPricingPreview();
  }

  private syncPricingPreview(): void {
    const planId = this.line.planId.trim();
    const requestId = ++this.pricingRequestId;

    if (!planId || this.serverTypesLoading) {
      if (!planId) {
        this.setPricingPreview(null);
        this.pricingLoading = false;
      }

      return;
    }

    this.syncLineState();
    this.pricingLoading = true;

    this.availabilityService
      .previewPricing({
        planId,
        requestedConfig: this.line.requestedConfig,
        addonIds: this.line.addonIds,
        ...(this.line.customerCloud ? { customerCloud: true } : {}),
      })
      .subscribe({
        next: (response) => {
          if (requestId !== this.pricingRequestId) {
            return;
          }

          this.setPricingPreview(response);
          this.pricingLoading = false;
          this.cdr.detectChanges();
        },
        error: () => {
          if (requestId !== this.pricingRequestId) {
            return;
          }

          this.setPricingPreview(null);
          this.pricingLoading = false;
          this.cdr.detectChanges();
        },
      });
  }

  /** Offer lines on the customer's own cloud account may use every provider of the plan. */
  private resolveSelectableProviders(plan: ServicePlanResponse): string[] {
    const allowed = this.resolvePlanAllowedProviders(plan);

    return plan.allowCustomerProviderSelection === true && !this.line.customerCloud
      ? selectableOrderProviders(plan, allowed)
      : allowed;
  }

  private resolvePlanAllowedProviders(plan: ServicePlanResponse): string[] {
    const serviceType = this.serviceTypes().find((entry) => entry.id === plan.serviceTypeId);
    const planAllowedRaw = normalizeAllowedProviders(plan.allowedProviders);

    if (!serviceType) {
      return planAllowedRaw;
    }

    const typeAllowed = this.resolveServiceTypeAllowedProviders(serviceType);
    const planAllowed = planAllowedRaw.filter((id) => typeAllowed.includes(id));

    if (plan.allowCustomerProviderSelection === true) {
      return planAllowed.length > 0 ? planAllowed : typeAllowed;
    }

    if (planAllowed.length > 0) {
      return planAllowed;
    }

    return typeAllowed[0] ? [typeAllowed[0]] : [];
  }

  private resolveServiceTypeAllowedProviders(serviceType: ServiceTypeResponse): string[] {
    const fromList = normalizeAllowedProviders(serviceType.allowedProviders);

    if (fromList.length > 0) {
      return fromList;
    }

    const primary = serviceType.provider?.trim();

    return primary ? [primary] : [];
  }

  private resolveOrderProviderId(plan: ServicePlanResponse, _serviceTypes: ServiceTypeResponse[]): string | null {
    const allowed = this.resolveSelectableProviders(plan);

    if (plan.allowCustomerProviderSelection === true && allowed.length > 0) {
      const chosen = this.provisioningProvider.trim();

      return allowed.includes(chosen) ? chosen : allowed[0];
    }

    return allowed[0] ?? null;
  }

  private resolvePlanDefaultServerType(
    defaults: Record<string, unknown>,
    providerId: string | null | undefined,
  ): string {
    const provider = providerId?.trim() ?? '';
    const byProvider = defaults['serverTypeByProvider'];

    if (provider && byProvider && typeof byProvider === 'object' && !Array.isArray(byProvider)) {
      const mapped = (byProvider as Record<string, unknown>)[provider];

      if (typeof mapped === 'string' && mapped.trim()) {
        return mapped.trim();
      }
    }

    const legacy = defaults['serverType'];

    return typeof legacy === 'string' ? legacy.trim() : '';
  }

  private resolvePlanDefaultGeography(
    defaults: Record<string, unknown>,
    providerId: string | null | undefined,
    field: 'region' | 'location',
  ): string {
    const provider = providerId?.trim() ?? '';
    const byProvider = defaults['geographyByProvider'];

    if (provider && byProvider && typeof byProvider === 'object' && !Array.isArray(byProvider)) {
      const mapped = (byProvider as Record<string, unknown>)[provider];

      if (typeof mapped === 'string' && mapped.trim()) {
        return mapped.trim();
      }
    }

    const fromField = defaults[field];

    return typeof fromField === 'string' ? fromField.trim() : '';
  }

  private resolveOrderGeography(
    plan: ServicePlanResponse,
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
    providerId?: string | null,
  ): { field: 'region' | 'location'; options: string[] } | null {
    if (!plan.allowCustomerLocationSelection) {
      return null;
    }

    const full = this.getProviderSchemaFull(serviceTypes, providerDetails, plan.serviceTypeId, providerId);
    const props = full?.['properties'] as Record<string, { type?: string; enum?: unknown[] }> | undefined;

    if (!props) {
      return null;
    }

    const pick = (key: 'region' | 'location'): { field: 'region' | 'location'; options: string[] } | null => {
      const property = props[key];

      if (!property || String(property.type) !== 'string' || !Array.isArray(property.enum)) {
        return null;
      }

      const options = property.enum.filter((value): value is string => typeof value === 'string');

      return options.length > 0 ? { field: key, options } : null;
    };

    return pick('region') ?? pick('location');
  }

  private getProviderSchemaFull(
    serviceTypes: ServiceTypeResponse[],
    providerDetails: ProviderDetail[],
    serviceTypeId: string | null | undefined,
    providerId?: string | null,
  ): Record<string, unknown> | null {
    if (
      !serviceTypeId?.trim() ||
      isNoneServiceTypeId(serviceTypeId) ||
      !serviceTypes.length ||
      !providerDetails.length
    ) {
      return null;
    }

    const serviceType = serviceTypes.find((entry) => entry.id === serviceTypeId);

    if (!serviceType) {
      return null;
    }

    const effectiveProviderId =
      providerId?.trim() ||
      normalizeAllowedProviders(serviceType.allowedProviders)[0] ||
      serviceType.provider?.trim() ||
      null;

    if (!effectiveProviderId) {
      return null;
    }

    const detail = providerDetails.find((entry) => entry.id === effectiveProviderId);

    return (detail?.configSchema as Record<string, unknown>) ?? null;
  }
}
