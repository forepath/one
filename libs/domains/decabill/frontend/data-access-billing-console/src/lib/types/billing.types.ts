// Types based on OpenAPI spec for Billing Service API

import type { CatalogCurrencyPrice, CatalogPrice, StartRatesInput, StartRatesResponse } from './catalog-prices.types';
import type { CustomerCloudAccountMode, CustomerCloudPricingMode } from './customer-cloud-accounts.types';
import type { CustomerReferences, CustomerReferencesInput } from './customer-references.types';
import type {
  DeliveryTermsCode,
  DocumentTerms,
  DocumentTermsInput,
  EffectiveDocumentTerms,
} from './document-terms.types';
import type { ServicePlanInventoryArticle } from './inventory.types';
import type { NodeAgentSummary } from './node-agent.types';
import type { NotificationRouting } from './notification-routing.types';
import type { DeliveryAddressSnapshot, OrderHandling } from './shop.types';
import type { CustomerDeliveryPreference, DocumentDeliveryChannel, PostalDeliveryCapability } from './spooler.types';

// Enums
/** `once`: charged a single time at activation; the plan runs until cancelled. */
export type BillingIntervalType = 'hour' | 'day' | 'month' | 'year' | 'once';

export type SubscriptionStatus =
  | 'active'
  | 'pending_backorder'
  | 'pending_cancel'
  | 'pending_config_change'
  | 'pending_withdrawal'
  | 'pending_instant_cancel'
  | 'canceled'
  /** Plan with confirmation handling: waits for an administrator. */
  | 'pending_confirmation';

export type BackorderStatus = 'pending' | 'retrying' | 'fulfilling' | 'fulfilled' | 'cancelled' | 'failed';

export type UserRole = 'user' | 'manager' | 'admin';

// Provider details (GET /service-types/providers)
export interface ProviderEnvDefaultField {
  envKey: string;
  label: string;
  sensitive: boolean;
  type: 'string';
}

export type MeterAggregator = 'max' | 'min' | 'avg' | 'first' | 'last' | 'sum' | 'sum_positive_deltas';

/** What a provider, and with it a plan, delivers. */
export type ServiceKind = 'server' | 'domain';

export interface ProviderDetail {
  id: string;
  displayName: string;
  configSchema?: Record<string, unknown>;
  envDefaultFields?: ProviderEnvDefaultField[];
  supportsAddons?: boolean;
  supportsServerTypeUpgrade?: boolean;
  supportsServerTypeDowngrade?: boolean;
  /** Servers fetch their cloud-init user data from the billing API (no provider user data size limit). */
  supportsRemoteUserData?: boolean;
  /**
   * Interchangeability key for multi-provider service types.
   * Missing/empty ⇒ provider is only compatible with itself (`self:{id}`).
   */
  compatibilityGroup?: string;
  /** Required meters declared by the provider implementation. */
  meters?: DeclaredMeterDefinition[];
  /** Provider offers an operating system image catalog (GET .../providers/:id/os-images). */
  supportsOsImageSelection?: boolean;
  /** Customers may run services of this provider in their own cloud account (credentials verified by Decabill). */
  supportsCustomerCloudAccounts?: boolean;
  /** Server types and prices differ per region: load them for the chosen region. */
  hasRegionalCatalog?: boolean;
  /** Administrators only: the platform has complete credentials (service types may still bring their own). */
  credentialsConfigured?: boolean;
  /** What the provider delivers: `server` (default) or `domain` (registrars). */
  serviceKind?: ServiceKind;
}

/** Operating system image a provider offers (GET /service-types/providers/:providerId/os-images). */
export interface OsImage {
  /** Canonical provider-neutral id `<distribution>-<version>` (e.g. `ubuntu-26.04`). */
  id: string;
  /** Provider image reference (Hetzner image name, DigitalOcean slug). */
  providerImage: string;
  /** Lower-case distribution (e.g. `ubuntu`). */
  distribution: string;
  /** Distribution version (e.g. `26.04`). */
  version: string;
  /** Human-readable label (e.g. `Ubuntu 26.04`). */
  label: string;
  /** CPU architectures the image exists for (`x86`, `arm`). Empty when unknown. */
  architectures: string[];
  /** Regions the image is available in; omitted when available everywhere. */
  regions?: string[];
  /** True when the provider marks the image deprecated. */
  deprecated?: boolean;
}

export interface DeclaredMeterDefinition {
  key: string;
  name: string;
  description?: string;
  unitLabel?: string;
  aggregator: MeterAggregator;
  defaultUnitPriceNet: number;
  defaultIncludedUsage?: number;
  /** When set, the meter-collect job pulls on this interval (ms). */
  collectionIntervalMs?: number;
}

export interface AddonModuleDetail {
  key: string;
  displayName: string;
  /** Child addons (by catalog addon key) the module declares; shown locked on the addon. */
  childAddons?: Array<{ addonKey: string; mandatory: boolean }>;
  /** Modules the module requires on the same service; their catalog add-ons are shown locked as children. */
  requiredModules?: Array<{ moduleKey: string }>;
  meters: DeclaredMeterDefinition[];
}

/** Child addon of an addon, script or integrated stack. */
export interface ChildAddonLink {
  addonId: string;
  /** Cannot be deselected while the parent is selected. */
  mandatory: boolean;
  /** Declared by a code module (read-only for admins). */
  declared?: boolean;
  /**
   * Required module of the parent (always mandatory and declared): selected with the parent, but never removed
   * together with it.
   */
  dependency?: boolean;
}

export interface UpdateChildAddonsDto {
  childAddonIds: string[];
  mandatoryChildAddonIds: string[];
}

// Provider server type with specs and pricing (GET .../providers/:id/server-types)
export interface ServerType {
  id: string;
  name: string;
  cores: number;
  memory: number;
  disk: number;
  /** Provider (purchase) prices: admins only. */
  priceMonthly?: number;
  priceHourly?: number;
  description?: string;
  /** Final net period price of the requested plan on this server type (when the request names a plan). */
  customerPrice?: number;
  /** Customers: currency of `customerPrice` (their billing currency); admins: EUR (provider prices). */
  currency?: string;
  /** No price available (no exchange rate): `customerPrice` is missing. */
  priceUnavailable?: boolean;
  /** CPU architecture (`x86` | `arm`) when the provider reports it. */
  architecture?: string;
}

// Provider geography option (GET .../providers/:id/locations)
export interface ProviderLocation {
  id: string;
  name: string;
  city?: string;
  country?: string;
}

// Statutory withdrawal
export interface WithdrawalPolicy {
  periodDays: number;
  allowedAfterProvisioning: boolean;
  unprovisionedAlwaysWithdrawable: true;
  provisionedRefundPolicy: 'unused_period_prorated' | 'full_price';
}

export interface WithdrawalEligibility {
  canWithdraw: boolean;
  phase: string;
  deadline?: string;
  reason?: string;
  estimatedRefundGross?: number;
}

export interface WithdrawalResult {
  refundNet?: number;
  refundGross?: number;
  creditNoteNumber?: string;
  paymentRefundStatus: 'not_applicable' | 'pending' | 'succeeded' | 'failed';
}

// Service Types
export interface ServiceTypeResponse {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  /** Primary provider id; null when None (no cloud provider). */
  provider: string | null;
  /** Interchangeable provider ids (first is primary). Empty means None. */
  allowedProviders: string[];
  configSchema: Record<string, unknown>;
  disallowStatutoryWithdrawal: boolean;
  isActive: boolean;
  providerDefaultsConfigured?: Record<string, boolean>;
  createdAt: string;
  updatedAt: string;
}

export interface CreateServiceTypeDto {
  key: string;
  name: string;
  description?: string;
  /**
   * Primary provider id (first of allowedProviders). Null/empty with empty allowedProviders means None.
   * When omitted, derived from allowedProviders[0].
   */
  provider?: string | null;
  /** Interchangeable provider ids (order preserved; first is primary). Empty means None. */
  allowedProviders?: string[];
  configSchema?: Record<string, unknown>;
  disallowStatutoryWithdrawal?: boolean;
  isActive?: boolean;
  providerDefaults?: Record<string, string>;
}

export interface UpdateServiceTypeDto {
  name?: string;
  description?: string;
  provider?: string | null;
  allowedProviders?: string[];
  configSchema?: Record<string, unknown>;
  disallowStatutoryWithdrawal?: boolean;
  isActive?: boolean;
  providerDefaults?: Record<string, string>;
}

// Scripts
/** Modes admins can choose; `module` marks integrated scripts (user data from the integrated stack, read-only). */
export type AdminScriptProvisioningMode = 'simple' | 'compose-template' | 'user-data-template';
export type ScriptProvisioningMode = AdminScriptProvisioningMode | 'module';

/** Values of the `authenticationMethod` product field of integrated stacks. */
export type IntegratedStackAuthenticationMethod = 'users' | 'api-key' | 'oidc' | 'saml';

/** Fixed choice of a config field. */
export interface ConfigFieldOption {
  value: string;
  label: string;
}

export interface ScriptEnvVariableDefinition {
  key: string;
  label: string;
  description?: string;
  showInOrderForm: boolean;
  hasDefault: boolean;
  useRandomDefault?: boolean;
  randomDefaultLength?: number;
  randomDefaultSpecialChars?: boolean;
  options?: ConfigFieldOption[];
}

export interface ScriptServiceTabDefinition {
  id: string;
  label: string;
  order: number;
}

export interface ScriptResponse {
  id: string;
  key: string;
  name: string;
  provisioningMode: ScriptProvisioningMode;
  description?: string | null;
  dockerImage?: string | null;
  containerPort: number;
  hostPort: number;
  workDir: string;
  dockerComposeTemplate?: string | null;
  userDataTemplate?: string | null;
  environmentVariables: ScriptEnvVariableDefinition[];
  serviceTabs?: ScriptServiceTabDefinition[];
  /** Addons selected together with this template (admin-managed). */
  childAddonIds?: string[];
  /** Subset of childAddonIds that cannot be deselected while this template is selected. */
  mandatoryChildAddonIds?: string[];
  /** Children declared by the template's code module (read-only). */
  declaredChildAddons?: ChildAddonLink[];
  defaultValues?: Record<string, string>;
  /** Operating system image ids / patterns the template supports; empty = every image. */
  compatibleOsImages?: string[];
  isActive: boolean;
  /**
   * Integrated script of an integrated stack (provisioning mode `module`): always active, not deletable; provisioning,
   * compatibility and declared children come from the stack. Name, description and child addons stay editable.
   */
  integrated?: boolean;
  /** Key of the integrated stack (plans offer it as `integrated:<moduleKey>`); null for admin scripts. */
  moduleKey?: string | null;
  /** Display name the integrated stack declares. */
  moduleDisplayName?: string | null;
  /** The stack is loaded from DYNAMIC_INTEGRATED_STACK_MODULES. */
  external?: boolean;
  /** False when the stack is no longer registered or cannot provision. */
  moduleAvailable?: boolean;
  /** False when an external stack declares its child addons in code (read-only). */
  childAddonsEditable?: boolean;
  /** Product config fields the integrated stack reads. */
  productConfigFields?: string[];
  /** Supported values of the authenticationMethod product field. */
  authenticationMethods?: IntegratedStackAuthenticationMethod[];
  /** Features of the integrated stack shown on the service page. */
  capabilities?: { consoleLink: boolean };
  createdAt: string;
  updatedAt: string;
}

export interface ScriptOrderField {
  key: string;
  label: string;
  description?: string | null;
  required: boolean;
  hasDefault: boolean;
  /** Fixed choices: the form shows a select. */
  options?: ConfigFieldOption[];
  /** Preselected choice; only set together with `options`. */
  defaultValue?: string;
}

export type PlanProvisioningOption =
  /** Integrated stack by key (first-party or externally loaded). */
  | { type: 'integrated'; service: string }
  | { type: 'custom'; scriptId: string }
  /** Bare server without a provisioning process (no integrated stack, no script). */
  | { type: 'none' };

export interface OrderProvisioningOption {
  optionKey: string;
  type: 'integrated' | 'custom' | 'none';
  /** Integrated stack key (type integrated). */
  service?: string;
  scriptId?: string;
  label: string;
  description?: string | null;
  /** Child addons selected together with this option; mandatory ones cannot be deselected. */
  childAddons?: ChildAddonLink[];
  /** Operating system image ids / patterns the option supports; empty = every image. */
  compatibleOsImages?: string[];
  /** Product config fields the integrated stack reads (type integrated). */
  productConfigFields?: string[];
  /** Supported values of the authenticationMethod product field (type integrated). */
  authenticationMethods?: IntegratedStackAuthenticationMethod[];
}

export interface CreateScriptDto {
  key: string;
  name: string;
  description?: string;
  provisioningMode?: AdminScriptProvisioningMode;
  dockerImage?: string;
  containerPort?: number;
  hostPort?: number;
  workDir?: string;
  dockerComposeTemplate?: string;
  userDataTemplate?: string;
  environmentVariables?: Array<{
    key: string;
    label: string;
    description?: string;
    showInOrderForm: boolean;
    useRandomDefault?: boolean;
    randomDefaultLength?: number;
    randomDefaultSpecialChars?: boolean;
  }>;
  serviceTabs?: ScriptServiceTabDefinition[];
  defaultValues?: Record<string, string>;
  childAddonIds?: string[];
  mandatoryChildAddonIds?: string[];
  /** Operating system image ids / patterns (`ubuntu-26.04`, `ubuntu-*`, `ubuntu>=24.04`); empty = every image. */
  compatibleOsImages?: string[];
  isActive?: boolean;
}

export interface UpdateScriptDto {
  name?: string;
  description?: string;
  provisioningMode?: AdminScriptProvisioningMode;
  dockerImage?: string;
  containerPort?: number;
  hostPort?: number;
  workDir?: string;
  dockerComposeTemplate?: string | null;
  userDataTemplate?: string | null;
  environmentVariables?: Array<{
    key: string;
    label: string;
    description?: string;
    showInOrderForm: boolean;
    useRandomDefault?: boolean;
    randomDefaultLength?: number;
    randomDefaultSpecialChars?: boolean;
  }>;
  serviceTabs?: ScriptServiceTabDefinition[];
  defaultValues?: Record<string, string>;
  childAddonIds?: string[];
  mandatoryChildAddonIds?: string[];
  /** Operating system image ids / patterns (`ubuntu-26.04`, `ubuntu-*`, `ubuntu>=24.04`); empty = every image. */
  compatibleOsImages?: string[];
  isActive?: boolean;
}

// Addons
export type AddonImplementationType = 'module' | 'script';

/** Same shape as script env vars; stored under addon `configSchema.environmentVariables`. */
export type AddonConfigEnvVariableDefinition = ScriptEnvVariableDefinition;

/** Admin write payload (server derives `hasDefault`). */
export type AddonConfigEnvVariableInput = Omit<ScriptEnvVariableDefinition, 'hasDefault'> & {
  hasDefault?: boolean;
};

export interface AddonConfigSchema {
  environmentVariables: AddonConfigEnvVariableDefinition[];
}

export interface AddonConfigSchemaInput {
  environmentVariables: AddonConfigEnvVariableInput[];
}

export type AddonConfigOrderField = ScriptOrderField;

export interface AddonResponse {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  implementationType: AddonImplementationType;
  moduleKey?: string | null;
  scriptTemplate?: string | null;
  deprovisionScriptTemplate?: string | null;
  metricsScriptTemplate?: string | null;
  configSchema: AddonConfigSchema | Record<string, unknown>;
  /** Decrypted defaults; only on admin GET by id / create / update. */
  defaultValues?: Record<string, string>;
  compatibleProviders: string[];
  /** Operating system image ids / patterns the addon supports; empty = every image. */
  compatibleOsImages?: string[];
  /** Integrated (first-party) catalog add-on: always active, not deletable, identity locked. */
  integrated?: boolean;
  /** Base price in EUR (derived from baseCurrencyBasePrice when baseCurrency is not EUR). */
  basePrice?: string | null;
  /** Currency the base price was entered in (EUR by default). */
  baseCurrency?: string;
  /** Entered base price in baseCurrency; null when baseCurrency is EUR. */
  baseCurrencyBasePrice?: string | null;
  priceIntervalType?: BillingIntervalType | null;
  priceIntervalValue?: number | null;
  isActive: boolean;
  meters?: AttachedMeterResponse[];
  /** Addons selected together with this one (admin-managed). */
  childAddonIds?: string[];
  /** Subset of childAddonIds that cannot be deselected while this addon is selected. */
  mandatoryChildAddonIds?: string[];
  /** Children declared by the addon's code module (read-only). */
  declaredChildAddons?: ChildAddonLink[];
  createdAt: string;
  updatedAt: string;
  /** Explicit base prices in currencies other than EUR. */
  prices?: CatalogPrice[];
  /** Effective base price per relevant currency (explicit or derived from EUR; amount null without rate). */
  currencyPrices?: CatalogCurrencyPrice[];
  /** Price set on customer cloud subscriptions: `standard` (same price) or `custom`. */
  customerCloudPricingMode?: CustomerCloudPricingMode;
  /** Custom customer cloud base price (EUR) and the entered amount of a non-EUR base currency. */
  customerCloudBasePrice?: string | null;
  customerCloudBaseCurrencyBasePrice?: string | null;
  /** Explicit customer cloud base prices in currencies other than EUR. */
  customerCloudPrices?: CatalogPrice[];
  /** Setup fee and first rate (admins only). */
  startRates?: StartRatesResponse;
}

// Usage meters
export type UsageAttachmentType = 'plan' | 'addon';

export interface MeterResponse {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  unitLabel?: string | null;
  aggregator: MeterAggregator;
  defaultUnitPriceNet: number;
  defaultIncludedUsage: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  /** Explicit default unit prices in currencies other than EUR. */
  prices?: CatalogPrice[];
  /** Effective default unit price per relevant currency. */
  currencyPrices?: CatalogCurrencyPrice[];
}

export interface CreateMeterDto {
  key: string;
  name: string;
  description?: string;
  unitLabel?: string;
  aggregator: MeterAggregator;
  defaultUnitPriceNet: number;
  defaultIncludedUsage?: number;
  isActive?: boolean;
  /** Explicit unit prices in other currencies (replaces all when sent). */
  prices?: CatalogPrice[];
}

export interface UpdateMeterDto {
  name?: string;
  description?: string | null;
  unitLabel?: string | null;
  aggregator?: MeterAggregator;
  defaultUnitPriceNet?: number;
  defaultIncludedUsage?: number;
  isActive?: boolean;
  /** Explicit unit prices in other currencies (replaces all when sent). */
  prices?: CatalogPrice[];
}

export interface AttachedMeterResponse {
  /** Id of the link row (target of the override's currency prices). */
  attachmentId?: string;
  meterId: string;
  key: string;
  name: string;
  description?: string | null;
  unitLabel?: string | null;
  aggregator: MeterAggregator;
  defaultUnitPriceNet: number;
  unitPriceNetOverride?: number | null;
  effectiveUnitPriceNet: number;
  defaultIncludedUsage: number;
  includedUsageOverride?: number | null;
  effectiveIncludedUsage: number;
  isActive: boolean;
  source?: 'manual' | 'module' | 'provider';
  required?: boolean;
  /** True when listed on a plan but sourced from the plan's service type. */
  inherited?: boolean;
  /** Customer-facing lists: currency of the unit prices (the customer's billing currency). */
  currency?: string;
  /** Customer-facing lists: no unit price in `currency` (the prices are null then). */
  priceUnavailable?: boolean;
  /** Explicit unit prices of the override in currencies other than EUR (only with an own unit price). */
  prices?: CatalogPrice[];
  /** Customer cloud price set: own unit price (null: standard; provider meters are then not charged). */
  customerCloudUnitPriceNetOverride?: number | null;
  customerCloudIncludedUsageOverride?: number | null;
  /** Unit price / included usage on customer cloud subscriptions (EUR). */
  customerCloudEffectiveUnitPriceNet?: number;
  customerCloudEffectiveIncludedUsage?: number;
  /** Explicit customer cloud unit prices in currencies other than EUR. */
  customerCloudPrices?: CatalogPrice[];
}

/** Customer cloud override of a meter link (unit price, included usage, explicit prices). */
export interface CustomerCloudMeterOverrideInput {
  customerCloudUnitPriceNet?: number | null;
  customerCloudIncludedUsage?: number | null;
  customerCloudPrices?: CatalogPrice[];
}

export interface AttachMeterDto extends CustomerCloudMeterOverrideInput {
  meterId: string;
  unitPriceNet?: number | null;
  includedUsage?: number | null;
  /** Explicit override unit prices in other currencies (needs `unitPriceNet`). */
  prices?: CatalogPrice[];
}

export interface UpdateAttachedMeterDto extends CustomerCloudMeterOverrideInput {
  unitPriceNet?: number | null;
  includedUsage?: number | null;
  /** Explicit override unit prices in other currencies (replaces all when sent; cleared with the override). */
  prices?: CatalogPrice[];
}

export interface SubscriptionMeterSummary {
  meterId: string;
  key: string;
  name: string;
  unitLabel?: string | null;
  aggregator: MeterAggregator;
  attachmentType: UsageAttachmentType;
  addonId?: string | null;
  addonName?: string | null;
  effectiveUnitPriceNet: number;
  effectiveIncludedUsage: number;
  aggregatedValue: number;
  billableValue: number;
  estimatedChargeNet: number;
  /** Currency of the unit price and estimate (the subscription currency; EUR when missing). */
  currency?: string;
  /** No unit price in `currency` right now (no exchange rate): the amounts are 0. */
  priceUnavailable?: boolean;
  entryCount: number;
  periodStart?: string | null;
  periodEnd?: string | null;
}

export interface MeterHistorySeriesPoint {
  period: string;
  value: number;
}

export interface MeterHistorySeries {
  meterId: string;
  key: string;
  name: string;
  unitLabel?: string | null;
  aggregator: MeterAggregator;
  attachmentType: UsageAttachmentType;
  addonId?: string | null;
  addonName?: string | null;
  series: MeterHistorySeriesPoint[];
  totalValue: number;
}

export type MeterHistoryGroupBy = 'day' | 'month';

export interface MeterHistoryFilters {
  from: string;
  to: string;
  groupBy: MeterHistoryGroupBy;
}

export interface SubscriptionMeterHistory {
  subscriptionId: string;
  from: string;
  to: string;
  groupBy: MeterHistoryGroupBy;
  meters: MeterHistorySeries[];
}

/** Payload of billing WebSocket `meterSummaryUpdate`. */
export interface BillingMeterSummaryUpdatePayload {
  subscriptionId: string;
  generatedAt: string;
  meters: SubscriptionMeterSummary[];
}

export interface UsageMeterEntryResponse {
  id: string;
  subscriptionId: string;
  meterId: string;
  value: number;
  attachmentType: UsageAttachmentType;
  addonId?: string | null;
  periodStart: string;
  periodEnd: string;
  usageSource: string;
  usagePayload: Record<string, unknown>;
  createdAt: string;
}

/** `GET /admin/billing/subscriptions/:id/meter-entries?limit&offset` (newest first). */
export interface PaginatedUsageMeterEntriesResponse {
  items: UsageMeterEntryResponse[];
  total: number;
  limit: number;
  offset: number;
}

export interface CreateUsageMeterEntryDto {
  meterId: string;
  value: number;
  attachmentType?: UsageAttachmentType;
  addonId?: string;
  periodStart: string;
  periodEnd: string;
  usagePayload?: Record<string, unknown>;
}

export interface UpdateUsageMeterEntryDto {
  meterId?: string;
  value?: number;
  attachmentType?: UsageAttachmentType;
  addonId?: string | null;
  periodStart?: string;
  periodEnd?: string;
  usagePayload?: Record<string, unknown>;
}

export interface PlanAddonOptionDto {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  implementationType: AddonImplementationType;
  basePrice?: string | null;
  priceIntervalType?: BillingIntervalType | null;
  priceIntervalValue?: number | null;
  /** Price for the plan's billing period in `currency` (`null` with `priceUnavailable`). */
  periodPrice: number | null;
  /** Currency of `basePrice` / `periodPrice` / meter prices (the customer's billing currency; EUR for admins). */
  currency?: string;
  /** No price in `currency`: the addon cannot be ordered right now. */
  priceUnavailable?: boolean;
  /** Customer-visible config fields (no secret values). */
  orderFields: AddonConfigOrderField[];
  /** Attached usage meters (read-only on customer order). */
  meters?: AttachedMeterResponse[];
  /** When true, the addon is required for this plan and cannot be deselected. */
  mandatory: boolean;
  /** Effective child addons selected together with this addon. */
  childAddons?: ChildAddonLink[];
  /** Only orderable as a mandatory child of a selected addon or of the provisioning option. */
  onlyAsChild?: boolean;
  /** Provider ids this addon supports; empty means all addon-capable providers. */
  compatibleProviders: string[];
  /** Operating system image ids / patterns the addon supports; empty = every image. */
  compatibleOsImages?: string[];
}

export interface CreateAddonDto {
  key: string;
  name: string;
  description?: string;
  implementationType: AddonImplementationType;
  moduleKey?: string;
  scriptTemplate?: string;
  deprovisionScriptTemplate?: string;
  metricsScriptTemplate?: string;
  configSchema?: AddonConfigSchemaInput | Record<string, unknown>;
  defaultValues?: Record<string, string>;
  compatibleProviders?: string[];
  /** Operating system image ids / patterns (`ubuntu-26.04`, `ubuntu-*`, `ubuntu>=24.04`); empty = every image. */
  compatibleOsImages?: string[];
  basePrice?: string;
  /** Currency basePrice is entered in (default EUR); prices may not list it. */
  baseCurrency?: string;
  priceIntervalType?: BillingIntervalType;
  priceIntervalValue?: number;
  childAddonIds?: string[];
  mandatoryChildAddonIds?: string[];
  isActive?: boolean;
  /** Explicit base prices in other currencies (replaces all when sent). */
  prices?: CatalogPrice[];
  /** Price set on customer cloud subscriptions (default standard). */
  customerCloudPricingMode?: CustomerCloudPricingMode;
  /** Custom customer cloud base price in the addon's base currency. */
  customerCloudBasePrice?: string | null;
  /** Explicit customer cloud base prices in other currencies (replaces all when sent). */
  customerCloudPrices?: CatalogPrice[];
  /** Setup fee and first rate next to the regular price; fields that are not sent stay as they are. */
  startRates?: StartRatesInput;
}

export interface UpdateAddonDto {
  name?: string;
  description?: string;
  implementationType?: AddonImplementationType;
  moduleKey?: string | null;
  scriptTemplate?: string | null;
  deprovisionScriptTemplate?: string | null;
  metricsScriptTemplate?: string | null;
  configSchema?: AddonConfigSchemaInput | Record<string, unknown>;
  defaultValues?: Record<string, string>;
  compatibleProviders?: string[];
  /** Operating system image ids / patterns (`ubuntu-26.04`, `ubuntu-*`, `ubuntu>=24.04`); empty = every image. */
  compatibleOsImages?: string[];
  basePrice?: string | null;
  /** Currency basePrice is entered in (default EUR); prices may not list it. */
  baseCurrency?: string;
  priceIntervalType?: BillingIntervalType | null;
  priceIntervalValue?: number | null;
  childAddonIds?: string[];
  mandatoryChildAddonIds?: string[];
  isActive?: boolean;
  /** Explicit base prices in other currencies (replaces all when sent). */
  prices?: CatalogPrice[];
  /** Price set on customer cloud subscriptions (default standard). */
  customerCloudPricingMode?: CustomerCloudPricingMode;
  /** Custom customer cloud base price in the addon's base currency. */
  customerCloudBasePrice?: string | null;
  /** Explicit customer cloud base prices in other currencies (replaces all when sent). */
  customerCloudPrices?: CatalogPrice[];
  /** Setup fee and first rate next to the regular price; fields that are not sent stay as they are. */
  startRates?: StartRatesInput;
}

// Service Plans
export interface ServicePlanOrderingHighlight {
  icon: string;
  text: string;
}

/** Picture of a plan in the plan responses (catalog cards). */
export interface ServicePlanImageRef {
  id: string;
  altText: string | null;
  contentType: string;
  /** Set when the picture is one of an included article (plan without own pictures). */
  articleId?: string;
}

/** Catalog picture of a plan (admin management). */
export interface ServicePlanImage {
  id: string;
  planId: string;
  fileName: string;
  contentType: string;
  byteSize: number;
  altText: string | null;
  position: number;
  createdAt: string;
}

export interface ServicePlanResponse extends DocumentTerms {
  id: string;
  serviceTypeId: string | null;
  name: string;
  description?: string | null;
  billingIntervalType: BillingIntervalType;
  billingIntervalValue: number;
  billingDayOfMonth?: number | null;
  cancelAtPeriodEnd: boolean;
  /** When true, the period is billed at start (prepaid). */
  billInAdvance: boolean;
  /** When true, price may be recalculated nightly from the provider catalog. */
  autoRecalculatePriceDaily: boolean;
  minCommitmentDays: number;
  noticeDays: number;
  /** Admins only (internal; customers get `customerPrice`). */
  basePrice?: string | null;
  /** Admins only (internal). */
  marginPercent?: string | null;
  /** Admins only (internal). */
  marginFixed?: string | null;
  /** Currency the plan is priced in (ISO code; EUR by default). `basePrice`/`marginFixed` stay the derived EUR values. */
  baseCurrency?: string;
  /** Admins only: base price as entered in `baseCurrency` (null for EUR plans). */
  baseCurrencyBasePrice?: string | null;
  /** Admins only: fixed margin as entered in `baseCurrency` (null for EUR plans). */
  baseCurrencyMarginFixed?: string | null;
  /**
   * Final net period price for the plan's own base price (server-computed; also sent to customers), in `currency`.
   * `null` with `priceUnavailable`.
   */
  customerPrice?: number | null;
  /** Currency of `customerPrice` and the meter prices: the customer's billing currency (admins: EUR). */
  currency?: string;
  /** No price in `currency` (no explicit price and no exchange rate): the plan cannot be ordered right now. */
  priceUnavailable?: boolean;
  providerConfigDefaults: Record<string, unknown>;
  orderingHighlights: ServicePlanOrderingHighlight[];
  allowCustomerLocationSelection: boolean;
  allowCustomerServerTypeSelection: boolean;
  allowedServerTypes: string[];
  /** When true, customers may choose provider from allowedProviders at checkout. */
  allowCustomerProviderSelection: boolean;
  /** Provider ids customers may select when allowCustomerProviderSelection is true. */
  allowedProviders: string[];
  /** Providers of the plan the platform can deploy to right now (complete credentials). */
  orderableProviders?: string[];
  /** False when the plan cannot be ordered: no provider with credentials and no customer cloud account. */
  isOrderable?: boolean;
  /** When true, customers choose the operating system image at checkout. */
  allowCustomerOsImageSelection: boolean;
  /** Canonical image ids customers may choose; empty = every compatible image. */
  allowedOsImages: string[];
  taxCategory?: TaxCategory;
  /** Admins only: articles handed out with the plan (per period, once, or lent). */
  inventoryArticles?: ServicePlanInventoryArticle[];
  /** `confirmation`: orders wait for an administrator. */
  orderHandling?: OrderHandling;
  /** The plan ships goods: ordering needs a default delivery address. */
  requiresDeliveryAddress?: boolean;
  /**
   * Catalog pictures (first = cover): the plan's own, else those of its first included article with pictures
   * (`articleId` set: read through the shop article pictures).
   */
  images?: ServicePlanImageRef[];
  /** Terms applied to this plan's invoices (plan override, else global default). */
  effectiveDocumentTerms?: EffectiveDocumentTerms;
  withdrawalPolicy: WithdrawalPolicy;
  isActive: boolean;
  meters?: AttachedMeterResponse[];
  createdAt: string;
  updatedAt: string;
  /** Admins only: explicit customer prices per period in currencies other than EUR. */
  prices?: CatalogPrice[];
  /** Admins only: effective customer price per relevant currency (explicit or derived; amount null without rate). */
  currencyPrices?: CatalogCurrencyPrice[];
  /** Whether customers may / must run the service in their own cloud account. */
  customerCloudAccountMode?: CustomerCloudAccountMode;
  /** Whether own domains of the services may / must be in the customer's own DNS account. */
  customerDnsAccountMode?: CustomerCloudAccountMode;
  customerCloudPricingMode?: CustomerCloudPricingMode;
  /** Admins only: custom customer cloud amounts (EUR) and entered amounts of a non-EUR base currency. */
  customerCloudBasePrice?: string | null;
  customerCloudMarginPercent?: string | null;
  customerCloudMarginFixed?: string | null;
  customerCloudBaseCurrencyBasePrice?: string | null;
  customerCloudBaseCurrencyMarginFixed?: string | null;
  /** Customer price per period (net, in `currency`) when the service runs in the customer's own cloud account. */
  customerCloudCustomerPrice?: number | null;
  /** Admins only: explicit customer cloud prices per period in other currencies. */
  customerCloudPrices?: CatalogPrice[];
  /** What the plan delivers: a server, or a domain at a registrar. */
  serviceKind?: ServiceKind;
  /** Setup fee and first price per period (net) the customer pays, in `currency`; null: none. */
  customerSetupFee?: number | null;
  customerFirstPrice?: number | null;
  customerCloudCustomerSetupFee?: number | null;
  customerCloudCustomerFirstPrice?: number | null;
  /** Editor values (admins only). */
  startRates?: StartRatesResponse;
}

export interface CreateServicePlanDto extends DocumentTermsInput {
  /** UUID of a service type, or null for no deployment. */
  serviceTypeId?: string | null;
  name: string;
  description?: string;
  billingIntervalType: BillingIntervalType;
  billingIntervalValue: number;
  billingDayOfMonth?: number;
  cancelAtPeriodEnd?: boolean;
  billInAdvance?: boolean;
  autoRecalculatePriceDaily?: boolean;
  minCommitmentDays?: number;
  noticeDays?: number;
  /** ISO code (default EUR). Not EUR: `basePrice`/`marginFixed` are amounts in this currency. Provider-priced plans stay EUR. */
  baseCurrency?: string;
  basePrice?: string;
  marginPercent?: string;
  marginFixed?: string;
  providerConfigDefaults?: Record<string, unknown>;
  orderingHighlights?: ServicePlanOrderingHighlight[];
  allowCustomerLocationSelection?: boolean;
  allowCustomerServerTypeSelection?: boolean;
  allowedServerTypes?: string[];
  allowCustomerProviderSelection?: boolean;
  allowedProviders?: string[];
  allowCustomerOsImageSelection?: boolean;
  /** Canonical image ids (e.g. `ubuntu-26.04`); empty = every compatible image. */
  allowedOsImages?: string[];
  taxCategory?: TaxCategory;
  /** Max 50, unique article ids, quantity > 0 with at most 3 decimals; null / empty clears. */
  inventoryArticles?: ServicePlanInventoryArticle[] | null;
  orderHandling?: OrderHandling;
  isActive?: boolean;
  /** Explicit customer prices per period in other currencies (replaces all when sent). */
  prices?: CatalogPrice[];
  /** Customer cloud accounts: `prohibited` (default), `optional` or `required`. */
  customerCloudAccountMode?: CustomerCloudAccountMode;
  /** Whether own domains of the services may / must be in the customer's own DNS account. */
  customerDnsAccountMode?: CustomerCloudAccountMode;
  /** Price set of customer cloud subscriptions (default standard). */
  customerCloudPricingMode?: CustomerCloudPricingMode;
  /** Custom customer cloud amounts in the plan's base currency (never derived from server types). */
  customerCloudBasePrice?: string | null;
  customerCloudMarginPercent?: string | null;
  customerCloudMarginFixed?: string | null;
  /** Explicit customer cloud prices per period in other currencies (replaces all when sent). */
  customerCloudPrices?: CatalogPrice[];
  /** Setup fee and first rate next to the regular price; fields that are not sent stay as they are. */
  startRates?: StartRatesInput;
}

export interface UpdateServicePlanDto extends DocumentTermsInput {
  name?: string;
  description?: string;
  billingIntervalType?: BillingIntervalType;
  billingIntervalValue?: number;
  billingDayOfMonth?: number;
  cancelAtPeriodEnd?: boolean;
  billInAdvance?: boolean;
  autoRecalculatePriceDaily?: boolean;
  minCommitmentDays?: number;
  noticeDays?: number;
  /** ISO code (default EUR). Not EUR: `basePrice`/`marginFixed` are amounts in this currency. Provider-priced plans stay EUR. */
  baseCurrency?: string;
  basePrice?: string;
  marginPercent?: string;
  marginFixed?: string;
  providerConfigDefaults?: Record<string, unknown>;
  orderingHighlights?: ServicePlanOrderingHighlight[];
  allowCustomerLocationSelection?: boolean;
  allowCustomerServerTypeSelection?: boolean;
  allowedServerTypes?: string[];
  allowCustomerProviderSelection?: boolean;
  allowedProviders?: string[];
  allowCustomerOsImageSelection?: boolean;
  /** Canonical image ids (e.g. `ubuntu-26.04`); empty = every compatible image. */
  allowedOsImages?: string[];
  taxCategory?: TaxCategory;
  /** Max 50, unique article ids, quantity > 0 with at most 3 decimals; null / empty clears. */
  orderHandling?: OrderHandling;
  inventoryArticles?: ServicePlanInventoryArticle[] | null;
  /** Request-only: migrate eligible subscriptions when commercial pricing fields change. */
  migrateExistingSubscriptions?: boolean;
  isActive?: boolean;
  /** Explicit customer prices per period in other currencies (replaces all when sent). */
  prices?: CatalogPrice[];
  /** Customer cloud accounts: `prohibited` (default), `optional` or `required`. */
  customerCloudAccountMode?: CustomerCloudAccountMode;
  /** Whether own domains of the services may / must be in the customer's own DNS account. */
  customerDnsAccountMode?: CustomerCloudAccountMode;
  /** Price set of customer cloud subscriptions (default standard). */
  customerCloudPricingMode?: CustomerCloudPricingMode;
  /** Custom customer cloud amounts in the plan's base currency (never derived from server types). */
  customerCloudBasePrice?: string | null;
  customerCloudMarginPercent?: string | null;
  customerCloudMarginFixed?: string | null;
  /** Explicit customer cloud prices per period in other currencies (replaces all when sent). */
  customerCloudPrices?: CatalogPrice[];
  /** Setup fee and first rate next to the regular price; fields that are not sent stay as they are. */
  startRates?: StartRatesInput;
}

// Subscriptions
export interface SubscriptionResponse {
  id: string;
  number: string;
  planId: string;
  /** Denormalized plan display name when provided by the API. */
  planName?: string;
  userId: string;
  status: SubscriptionStatus;
  currentPeriodStart?: string | null;
  currentPeriodEnd?: string | null;
  nextBillingAt?: string | null;
  cancelRequestedAt?: string | null;
  cancelEffectiveAt?: string | null;
  resumedAt?: string | null;
  withdrawnAt?: string | null;
  instantRemoval?: boolean;
  instantCanceledAt?: string | null;
  /** Where the plan's articles ship to (plans that ship goods). */
  deliveryAddress?: DeliveryAddressSnapshot | null;
  /** When an administrator confirmed / declined an order waiting for confirmation. */
  confirmationDecidedAt?: string | null;
  withdrawalEligibility?: WithdrawalEligibility;
  withdrawalResult?: WithdrawalResult;
  /** Gross price per billing period in `currency`. */
  periodTotalPrice?: number;
  /** Gross setup fee of the plan, charged once with the first invoice (missing without one). */
  setupFeeTotalPrice?: number;
  /** Gross plan price per billing period until `firstPeriodEndsAt`; `periodTotalPrice` applies afterwards. */
  firstPeriodTotalPrice?: number;
  firstPeriodEndsAt?: string;
  /** Price set: `standard` or `customer_cloud` (the service runs in the customer's own cloud account). */
  priceVariant?: 'standard' | 'customer_cloud';
  /** Currency the subscription bills in (customer currency at order time; EUR when missing). */
  currency?: string;
  meters?: SubscriptionMeterSummary[];
  items?: SubscriptionItemResponse[];
  /** The customer's references ("your reference"); null when none. */
  customerReferences?: CustomerReferences | null;
  createdAt: string;
  updatedAt: string;
}

/** SMTP configuration for cloud-init (email). */
export interface SmtpConfig {
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  from?: string;
}

/** OpenID Connect configuration (when authenticationMethod is oidc). */
export interface OidcConfig {
  issuer?: string;
  clientId?: string;
  clientSecret?: string;
  /** Required token audience of the API (OIDC_AUDIENCE). */
  audience?: string;
  /** Public client used by the console; defaults to clientId. */
  frontendClientId?: string;
}

/** SAML 2.0 identity provider configuration (when authenticationMethod is saml). */
export interface SamlConfig {
  idpSsoUrl?: string;
  idpCert?: string;
  idpIssuer?: string;
  spEntityId?: string;
  nameIdFormat?: string;
  emailAttribute?: string;
}

/** Git configuration for manager instances (GIT_* env vars). */
export interface GitConfig {
  repositoryUrl?: string;
  username?: string;
  token?: string;
  password?: string;
  privateKey?: string;
  commitAuthorName?: string;
  commitAuthorEmail?: string;
}

/**
 * Provisioned product service on a subscription item or cloud-init request: the key of an integrated stack
 * (first-party or externally loaded, e.g. agenstra-controller), `custom` (admin script) or `none` (bare server).
 */
export type ProvisioningServiceKind = string;

/** Integrated stack of a tracked service: display name and service page features (absent for custom and none). */
export interface TrackedServiceStack {
  label?: string;
  consoleLink: boolean;
}

/** Cloud-init related part of requestedConfig (authentication, SMTP, optional provisioning tokens). */
export interface RequestedConfigScript {
  /** Product service - controller, manager, custom script, or none (bare server). */
  service?: ProvisioningServiceKind;
  authenticationMethod?: string;
  staticApiKey?: string;
  disableSignup?: boolean;
  smtp?: SmtpConfig;
  oidc?: OidcConfig;
  saml?: SamlConfig;
  /** Optional Hetzner API token for nested provisioning from the instance. */
  hetznerApiToken?: string;
  /** Optional DigitalOcean API token for nested provisioning from the instance. */
  digitaloceanApiToken?: string;
  /** Optional Git configuration for manager instances. */
  git?: GitConfig;
}

export interface CreateSubscriptionDto {
  planId: string;
  addonIds?: string[];
  /** Per-addon order-form values, keyed by addon UUID then env key. */
  addonConfigs?: Record<string, Record<string, string>>;
  requestedConfig?: Record<string, unknown>;
  preferredAlternatives?: Record<string, unknown>;
  autoBackorder?: boolean;
  promotionCode?: string;
  promotionBenefitStartsAt?: string;
  /** Plans that ship goods: saved delivery address (default: the default delivery address). */
  deliveryAddressId?: string | null;
  /** The customer's references (purchase order number, ...). */
  customerReferences?: CustomerReferencesInput;
  /** Required for domain plans: registrations and transfers cannot be undone. */
  confirmDomainOrder?: boolean;
}

export interface CancelSubscriptionDto {
  reason?: string;
}

export interface WithdrawSubscriptionDto {
  reason?: string;
}

export interface ResumeSubscriptionDto {
  reason?: string;
}

// Subscription items and server info (overview / provisioned services)
export type ProvisioningStatus = 'pending' | 'active' | 'failed';

export interface SubscriptionItemResponse {
  id: string;
  subscriptionId: string;
  serviceTypeId: string | null;
  /** User-facing service type name from the catalog. */
  serviceTypeName?: string;
  /** Domains have no server: no server info and no power actions. */
  serviceKind?: ServiceKind;
  /** Alias; null when unset. */
  displayName?: string | null;
  /** Name without an alias: plan name, or the domain of a domain service. */
  defaultName?: string;
  provisioningStatus: ProvisioningStatus;
  provisionedAt?: string | null;
  hostname?: string | null;
  /** Provisioning service: integrated stack key, `custom` or `none`. */
  service?: ProvisioningServiceKind;
  /** Display name of the integrated stack (absent for custom scripts, bare servers and unloaded stacks). */
  serviceLabel?: string;
  /** Service page features of the integrated stack. */
  serviceCapabilities?: { consoleLink: boolean };
  /** True after the customer has revealed the provisioning SSH private key at least once. */
  sshAccessGranted?: boolean;
  /**
   * True when a live cloud provider reference exists.
   * The reference value itself is never returned by the API.
   */
  hasProviderReference?: boolean;
  /** Suspended services reject every customer action (admins keep full access). */
  suspended?: boolean;
  suspendedAt?: string | null;
  /** `payment` (dunning) or `administrative` (suspended by an admin); null when not suspended. */
  suspensionCause?: ServiceSuspensionCause | null;
  /** Customer cloud account the service runs in (null: platform infrastructure). */
  customerCloudAccountId?: string | null;
  /** Account name (detail responses). */
  customerCloudAccountName?: string | null;
  /** The teardown left the server in the customer's cloud account (credentials rejected). */
  leftInCustomerCloudAt?: string | null;
}

/** Why a service is suspended, as customers see it. */
export type ServiceSuspensionCause = 'payment' | 'administrative';

/** Admin detail: the suspension's source and internal reason. */
export interface AdminServiceSuspensionDetails {
  suspensionSource: 'admin' | 'dunning' | null;
  suspensionReason: string | null;
  /** Whether the provider can power the service off / on for a suspension. */
  suspensionSupported: boolean;
  /** False for services in a customer cloud account: no manual suspension. */
  manualSuspensionAllowed?: boolean;
}

/** Admin detail: how the cloud-init user data reached the server. */
export interface AdminScriptDelivery {
  /**
   * `remote`: bootstrap stub fetching the payload from the billing API; `inline`: full script in the provider's user
   * data; `agent`: the node agent runs the script (the provider received the agent installer).
   */
  mode: 'remote' | 'inline' | 'agent';
  /** Agent mode only: how the installer reached the server. */
  installerMode?: 'remote' | 'inline' | null;
  /** Remote only (null for inline delivery). */
  state: 'awaiting_fetch' | 'fetched' | 'acknowledged' | 'expired' | null;
  fetchCount: number;
  fetchedAt: string | null;
  acknowledgedAt: string | null;
  expiresAt: string | null;
}

/** `POST admin/billing/subscriptions/:id/items/:itemId/actions/suspend` (the reason stays internal). */
export interface SuspendServiceDto {
  reason?: string;
}

export interface ServiceSuspensionResponse {
  itemId: string;
  suspended: boolean;
  /** Whether the provider powered the service off / on (false: the suspension only blocks customer actions). */
  providerApplied: boolean;
}

export type ServiceDetailTabSource = 'details' | 'addon' | 'integrated' | 'script';

export interface ServiceDetailTabDto {
  id: string;
  label: string;
  order: number;
  /** Contributor key (addon moduleKey, integrated service id, or script key). */
  moduleKey: string | null;
  /** Contributor kind; optional for backward-compatible clients. */
  source?: ServiceDetailTabSource;
}

export interface ActiveSubscriptionAddonSummaryDto {
  id: string;
  addonId: string;
  key: string;
  name: string;
  moduleKey: string | null;
  status: string;
}

export interface SubscriptionItemDetailResponse extends SubscriptionItemResponse {
  serverInfo?: ServerInfoResponse;
  tabs: ServiceDetailTabDto[];
  activeAddons: ActiveSubscriptionAddonSummaryDto[];
  /** Summaries of active module add-ons, keyed by module key (e.g. `container-manager`). */
  addonSummaries?: Record<string, Record<string, unknown>>;
  /** Admin detail only. */
  suspension?: AdminServiceSuspensionDetails;
  /** Admin detail only. */
  scriptDelivery?: AdminScriptDelivery;
  /** Node agent of the service; absent without agent. */
  nodeAgent?: NodeAgentSummary;
}

export interface SubscriptionSshAccessKeyResponse {
  privateKey: string;
}

export interface ServerInfoResponse {
  name: string;
  publicIp: string;
  privateIp?: string;
  status: string;
  metadata?: Record<string, unknown>;
  hostname?: string | null;
  hostnameFqdn?: string | null;
}

/** Payload of billing WebSocket `dashboardStatusUpdate` (aligned with REST server-info fields). */
export interface BillingDashboardStatusItem {
  subscriptionId: string;
  itemId: string;
  service: ProvisioningServiceKind;
  /** Display name of the integrated stack (absent for custom scripts and bare servers). */
  serviceLabel?: string;
  /** Service page features of the integrated stack. */
  serviceCapabilities?: { consoleLink: boolean };
  /** User-facing service type name from the catalog. */
  serviceTypeName?: string;
  /** Customer-defined label; null when unset. */
  displayName?: string | null;
  name: string;
  publicIp: string;
  privateIp?: string;
  status: string;
  metadata?: Record<string, unknown>;
  hostname?: string;
  hostnameFqdn?: string;
  sshAccessGranted?: boolean;
}

export interface BillingDashboardStatusUpdatePayload {
  generatedAt: string;
  items: BillingDashboardStatusItem[];
}

// Backorders
export interface BackorderResponse {
  id: string;
  userId: string;
  serviceTypeId: string;
  planId: string;
  /** Denormalized plan display name when provided by the API. */
  planName?: string;
  status: BackorderStatus;
  failureReason?: string | null;
  requestedConfigSnapshot: Record<string, unknown>;
  providerErrors: Record<string, unknown>;
  preferredAlternatives: Record<string, unknown>;
  retryAfter?: string | null;
  periodTotalPrice?: number;
  /** Currency the backorder will bill in (the customer's billing currency; EUR when missing). */
  currency?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BackorderRetryDto {
  reason?: string;
  overrideConfig?: Record<string, unknown>;
}

export interface BackorderCancelDto {
  reason?: string;
}

// Availability
export interface AvailabilityCheckDto {
  serviceTypeId: string;
  region: string;
  serverType: string;
  requestedConfig?: Record<string, unknown>;
}

export interface AvailabilityResponse {
  isAvailable: boolean;
  reason?: string;
  alternatives?: Record<string, unknown>;
}

// Pricing
export interface PricingPreviewDto {
  planId: string;
  addonIds?: string[];
  requestedConfig?: Record<string, unknown>;
  /** Preview the customer cloud price set before an account is chosen (offer lines marked customer cloud). */
  customerCloud?: boolean;
}

export interface PricingPreviewAddonLine {
  addonId: string;
  name: string;
  /** In the preview `currency` (`null` when the addon has no price in it). */
  periodPrice: number | null;
  /** When true, the addon is incompatible with the selected provider and excluded from totals. */
  invalid?: boolean;
  /** No price in the preview currency: excluded from the totals. */
  unavailable?: boolean;
}

export interface PricingPreviewResponse {
  basePrice: number;
  marginPercent: number;
  marginFixed: number;
  /** Net price per billing period (excl. VAT). */
  totalPrice: number;
  taxTotal: number;
  totalGross: number;
  taxRate: number;
  taxCategory?: TaxCategory;
  addonLines?: PricingPreviewAddonLine[];
  addonsTotal?: number;
  grandTotal?: number;
  /** Currency of all amounts (the ordering customer's billing currency; EUR when missing). */
  currency?: string;
  /** The plan or a selected addon has no price in `currency`: the order cannot be placed right now. */
  priceUnavailable?: boolean;
  /** Price of the first period up to the next billing date, charged by the day; missing when it costs the full price. */
  firstPeriod?: {
    endsAt: string;
    days: number;
    fullDays: number;
    totalNet: number;
    taxTotal: number;
    totalGross: number;
  };
  /** Setup fees of the plan and its add-ons, charged once. */
  setup?: { totalNet: number; taxTotal: number; totalGross: number };
  /** Price per period until `endsAt`; afterwards the totals above apply. */
  firstRate?: { totalNet: number; taxTotal: number; totalGross: number; endsAt: string };
}

export interface TaxPreviewRates {
  standard: number;
  reduced: number;
}

export interface TaxPreviewLineItemDto {
  description?: string;
  quantity: number;
  unitPriceNet: number;
  taxCategory?: TaxCategory;
}

export interface TaxPreviewRequestDto {
  userId?: string;
  lineItems?: TaxPreviewLineItemDto[];
}

export interface TaxPreviewResponse {
  taxMode: string;
  taxCountryCode: string;
  chargeVat: boolean;
  taxNote: string | null;
  einvoiceTaxCategoryCode: string;
  rates: TaxPreviewRates;
  subtotalNet?: number;
  taxTotal?: number;
  totalGross?: number;
  lines?: Array<{
    description: string;
    quantity: number;
    unitPriceNet: number;
    taxCategory: TaxCategory;
    taxRate: number;
    lineNet: number;
    lineTax: number;
    lineGross: number;
  }>;
}

// Customer Profile
export type CustomerType = 'business' | 'consumer';

export type VatIdValidationStatus = 'none' | 'pending' | 'valid' | 'invalid' | 'unavailable';

export type VatIdValidationSource = 'vies_sync' | 'vies_async' | 'admin' | 'format_only';

export interface CustomerProfileResponse {
  id: string;
  userId: string;
  customerNumber: string;
  firstName?: string | null;
  lastName?: string | null;
  company?: string | null;
  customerType?: CustomerType | null;
  vatId?: string | null;
  vatIdValidationStatus?: VatIdValidationStatus;
  vatIdValidatedAt?: string | null;
  vatIdValidationSource?: VatIdValidationSource | null;
  addressLine1?: string | null;
  addressLine2?: string | null;
  postalCode?: string | null;
  city?: string | null;
  state?: string | null;
  country?: string | null;
  email?: string | null;
  phone?: string | null;
  /** Custom notification routing by group (empty = everything goes to `email`). */
  notificationRouting?: NotificationRouting;
  /** Preferred output language of documents and emails (`en`, `de`); null = tenant default language. */
  language?: string | null;
  /** `email` (default) or `letter`: documents are also posted, in addition to the email. */
  preferredDeliveryChannel?: CustomerDeliveryPreference;
  /** Letters can be chosen (the tenant has a configured postal provider). */
  postalDeliveryAvailable?: boolean;
  /** E-invoice format override; null = issuer default. */
  einvoiceFormat?: string | null;
  /** BT-10 buyer reference (Leitweg-ID for German public buyers). */
  buyerReference?: string | null;
  /** Electronic address `scheme:id` (Peppol EAS code), e.g. `0088:4012345000009`. */
  einvoiceEndpoint?: string | null;
  /** Standing order reference used on documents without an order reference of their own. */
  standingOrderReference?: string | null;
  /** Every order needs an order reference (offer acceptance and checkout refuse without one). */
  orderReferenceRequired?: boolean;
  stripeCustomerId?: string | null;
  autoBillingEnabled?: boolean;
  hasPaymentMethodOnFile?: boolean;
  supportsAutoPayment?: boolean;
  /** Stored billing currency; `null` = tenant default. Change it with `PUT /customer-profile/currency`. */
  billingCurrency?: string | null;
  /** Currency the customer is billed and priced in (stored value, else tenant default, else EUR). */
  effectiveCurrency?: string;
  /** The billing currency can be changed now (nothing open). */
  currencyChangeable?: boolean;
  /** What keeps the billing currency fixed (empty when changeable). */
  currencyBlockers?: CustomerCurrencyBlocker[];
  pendingOffersCount?: number;
  actionRequiredOffersCount?: number;
  createdAt: string;
  updatedAt: string;
}

/** Kind of open business that keeps a customer's billing currency fixed. */
export type CustomerCurrencyBlockerReason = 'subscriptions' | 'open_positions' | 'invoices' | 'offers' | 'promotions';

export interface CustomerCurrencyBlocker {
  reason: CustomerCurrencyBlockerReason;
  count: number;
}

export interface CustomerProfileDto {
  firstName?: string;
  lastName?: string;
  company?: string;
  customerType?: CustomerType;
  vatId?: string | null;
  addressLine1?: string;
  addressLine2?: string;
  postalCode?: string;
  city?: string;
  state?: string;
  country?: string;
  email?: string;
  phone?: string;
  /** Custom notification routing; replaces the stored routing as a whole when given. */
  notificationRouting?: NotificationRouting | null;
  /** Preferred output language (`en`, `de`); null / '' = tenant default language. */
  language?: string | null;
  preferredDeliveryChannel?: CustomerDeliveryPreference;
  /** E-invoice format override; null / empty = issuer default. */
  einvoiceFormat?: string | null;
  /** BT-10 buyer reference (Leitweg-ID), max 64 characters. */
  buyerReference?: string | null;
  /** Electronic address `scheme:id`. */
  einvoiceEndpoint?: string | null;
  /** Standing order reference ("your reference" on documents without one of their own), max 64 characters. */
  standingOrderReference?: string | null;
  /** Every order needs an order reference. */
  orderReferenceRequired?: boolean;
}

// Invoices
export type InvoiceStatus =
  | 'draft'
  | 'issued'
  | 'paid'
  | 'partially_paid'
  | 'overdue'
  | 'void'
  /** Settled by credit notes / customer credit (no cash). */
  | 'credited'
  /** Remaining balance written off as uncollectible. */
  | 'written_off';

export type TaxCategory = 'standard' | 'reduced' | 'custom';

export interface InvoiceResponse {
  id: string;
  subscriptionId?: string;
  invoiceNumber?: string | null;
  status?: InvoiceStatus | string | null;
  balance?: number | null;
  totalGross?: number | null;
  /** ISO 4217 code of `balance` and `totalGross` (EUR when missing). */
  currency?: string | null;
  subscriptionNumber?: string | null;
  createdAt: string;
  /** Issue date (null for drafts). */
  issuedAt?: string | null;
  dueDate?: string | null;
  paidAt?: string | null;
  canPay: boolean;
  canDownload: boolean;
  canPreview: boolean;
  canDownloadVoidDocument?: boolean;
  canDownloadEffortReport?: boolean;
  voidDocumentNumber?: string | null;
  autoPaymentStatus?: string | null;
  /** Open balance above zero but below the minimum payable amount (EUR; other currencies at today's rate). */
  belowMinimumPayment?: boolean;
  /** Highest dunning notice level issued (0 = none). */
  dunningLevel?: number;
  /** `active`, `paused`, `in_collection`, `closed` or null (no dunning). */
  dunningStatus?: string | null;
  /** The customer's references ("your reference"); null when none. */
  customerReferences?: CustomerReferences | null;
}

export interface InvoiceLineItemResponse {
  description: string;
  quantity: number;
  unitPriceNet: number;
  taxCategory: TaxCategory;
  taxRate: number;
  lineNet: number;
  lineTax: number;
  lineGross: number;
  /** Set on article positions (inventory withdrawal on issue). */
  inventoryArticleId?: string | null;
}

export interface InvoiceTaxBreakdown {
  taxCategory: TaxCategory;
  taxRate: number;
  taxAmount: number;
}

export interface InvoiceDetailResponse {
  id: string;
  subscriptionId?: string;
  invoiceNumber?: string | null;
  status: InvoiceStatus | string;
  currency: string;
  subtotalNet: number;
  taxTotal: number;
  totalGross: number;
  balanceDue: number;
  lineItems: InvoiceLineItemResponse[];
  taxBreakdown: InvoiceTaxBreakdown[];
  issuedAt?: string | null;
  dueDate?: string | null;
  /** Payment terms frozen at issuance (null for drafts and legacy invoices). */
  paymentDueDays?: number | null;
  /** Delivery terms frozen at issuance. */
  deliveryTermsCode?: DeliveryTermsCode | null;
  deliveryTermsPlace?: string | null;
  deliveryTermsText?: string | null;
  /** Free-text document note printed on the PDF and embedded in the e-invoice (BT-22); null when none. */
  note?: string | null;
  /** The customer's references ("your reference"); null when none. */
  customerReferences?: CustomerReferences | null;
  paidAt?: string | null;
  createdAt: string;
  canPay: boolean;
  canDownload: boolean;
  canPreview: boolean;
  canDownloadVoidDocument?: boolean;
  canDownloadEffortReport?: boolean;
  voidDocumentNumber?: string | null;
  /** Open balance above zero but below the minimum payable amount (EUR; other currencies at today's rate). */
  belowMinimumPayment?: boolean;
}

export interface CreateInvoiceDto {
  description?: string;
}

export interface CreateInvoiceResponse {
  invoiceRefId: string;
  invoiceNumber?: string;
}

export interface InitiatePaymentResponse {
  checkoutUrl: string;
}

/** Amount a report left out because no exchange rate exists (original currency and amount). */
export interface BillingFxUnconvertedAmount {
  currency: string;
  amount: number;
}

export interface InvoicesSummaryResponse {
  openOverdueCount: number;
  /** Open balance in `currency` (today's rate). */
  openOverdueTotal: number;
  /** Day of month (1-28) when the user is billed for open positions. */
  billingDayOfMonth: number;
  /** Total amount of unbilled open positions (to be invoiced on the next billing day), in `currency`. */
  unbilledTotal: number;
  /** ISO 4217 code of `openOverdueTotal` and `unbilledTotal` (the tenant's functional currency). */
  currency?: string;
  /** Amounts left out of the totals (no exchange rate). */
  unconverted?: BillingFxUnconvertedAmount[];
  /** Minimum balance due required for Checkout / payment-method charges, in `minCheckoutPaymentCurrency`. */
  minCheckoutPaymentAmount?: number;
  /** ISO 4217 code of `minCheckoutPaymentAmount` (EUR; other invoice currencies are compared at today's rate). */
  minCheckoutPaymentCurrency?: string;
  pendingOffersCount?: number;
  /** Size of the invoice history (pager total without search). */
  historyCount?: number;
}

/** Catalog counts for the current user (independent of list pagination / search). */
export interface SubscriptionsSummaryResponse {
  total: number;
  active: number;
  pendingBackorders: number;
}

// Usage
export interface UsageSummary {
  subscriptionId: string;
  periodStart: string;
  periodEnd: string;
  usagePayload: Record<string, unknown>;
}

export interface CreateUsageRecordDto {
  subscriptionId: string;
  periodStart: string;
  periodEnd: string;
  usagePayload?: Record<string, unknown>;
  meterId?: string;
  value?: number;
  attachmentType?: UsageAttachmentType;
  addonId?: string;
}

export interface UsageRecordResponse {
  id: string;
  subscriptionId: string;
  periodStart: string;
  periodEnd: string;
  usageSource: string;
  usagePayload: Record<string, unknown>;
  meterId?: string;
  value?: number;
  attachmentType?: UsageAttachmentType;
  addonId?: string | null;
  createdAt: string;
}

// Authentication
export interface LoginDto {
  email: string;
  password: string;
}

export interface LoginResponse {
  access_token: string;
  user: UserResponse;
}

export interface RegisterDto {
  email: string;
  password: string;
}

export interface RegisterResponse {
  user: UserResponse;
  message: string;
}

export interface ConfirmEmailDto {
  email: string;
  code: string;
}

export interface RequestPasswordResetDto {
  email: string;
}

export interface ResetPasswordDto {
  email: string;
  code: string;
  newPassword: string;
}

export interface ChangePasswordDto {
  currentPassword: string;
  newPassword: string;
  newPasswordConfirmation: string;
}

// Users
export interface UserResponse {
  id: string;
  email: string;
  role: UserRole;
  emailConfirmedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateUserDto {
  email: string;
  password: string;
  role?: UserRole;
  emailConfirmed?: boolean;
  sendConfirmationEmail?: boolean;
}

export interface UpdateUserDto {
  email?: string;
  password?: string;
  role?: UserRole;
  emailConfirmed?: boolean;
  sendConfirmationEmail?: boolean;
}

// Common
export interface ErrorResponse {
  statusCode: number;
  message: string;
  error: string;
}

export interface MessageResponse {
  message: string;
}

// Pagination
export interface ListParams {
  limit?: number;
  offset?: number;
  search?: string;
}

/** Backorder list query: `status` = only these statuses (e.g. `['pending', 'retrying']`). */
export interface BackordersListParams extends ListParams {
  status?: string[];
}

// Admin Billing
export interface AdminBillingSummaryResponse {
  subscriptionsCount: number;
  activeSubscriptionsCount: number;
  openOverdueCount: number;
  openOverdueTotal: number;
  unbilledTotal: number;
  /** ISO 4217 code of the amounts (the tenant's functional currency). */
  currency?: string;
  unconverted?: BillingFxUnconvertedAmount[];
}

export interface AdminBillNowDto {
  userId?: string;
}

export interface AdminBillNowResponse {
  queued: boolean;
  requestId: string;
  userCount: number;
}

export interface AdminInvoiceListItem extends InvoiceResponse {
  userId: string;
  userEmail?: string;
  /** Billing-profile name (company, else first + last name); shown instead of the email in admin lists. */
  customerName?: string;
  /** When the invoice was sent to the customer; null when issued without notification. */
  sentAt?: string | null;
  /** How the invoice was sent (email, letter, manual); null while unsent. */
  sentVia?: DocumentDeliveryChannel | null;
  /** When the credit note of a voided invoice was sent; null when not sent. */
  voidDocumentSentAt?: string | null;
  /** How the credit note was sent; null while unsent. */
  voidDocumentSentVia?: DocumentDeliveryChannel | null;
  /** Issued (not voided) and not sent yet: send (email / letter) and mark-sent apply. */
  canSend?: boolean;
  /** Voided and its credit note not sent yet: the credit-note send / mark-sent actions apply. */
  canSendCreditNote?: boolean;
  /** Set on send responses: the spool job delivering the document. */
  spoolJobId?: string;
  /** Open (or last) collection case of the invoice. */
  collectionCaseId?: string | null;
  /** Accepted offer the invoice was created for; null otherwise. */
  offerId?: string | null;
  /** Draft held for an accepted offer (`delayed` / `manual` invoicing): locked, only issued. */
  heldForOffer?: boolean;
  /** Automatic release date of a held draft; null when it is issued manually. */
  scheduledIssueAt?: string | null;
}

export interface PaginatedAdminInvoicesResponse {
  items: AdminInvoiceListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface AdminSubscriptionListItem extends SubscriptionResponse {
  userEmail?: string;
  /** Billing-profile name (company, else first + last name); shown instead of the email in admin lists. */
  customerName?: string;
  planName?: string;
  /** Plan billing interval (price cell `€5.95 / Monthly`). */
  billingIntervalType?: BillingIntervalType | string;
  billingIntervalValue?: number;
}

export interface AdminSubscriptionsListParams {
  limit?: number;
  offset?: number;
  search?: string;
  userId?: string;
}

export interface PaginatedAdminSubscriptionsResponse {
  items: AdminSubscriptionListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface MarkInvoicePaymentStatusDto {
  reason?: string;
  paidAt?: string;
  /** Partial amount (gross, document currency); defaults to the full balance due. */
  amount?: number;
}

/** Admin write-off of an uncollectible balance or manual refund of a customer credit. */
export interface RecordInvoiceSettlementDto {
  amount?: number;
  occurredAt?: string;
  reason?: string;
}

export type InvoiceSettlementType =
  | 'payment'
  | 'payment_reversal'
  | 'credit'
  | 'refund'
  | 'write_off'
  | 'write_off_reversal'
  | 'discount'
  | 'credit_transfer_in'
  | 'credit_transfer_out'
  | 'default_interest'
  | 'dunning_charge'
  | 'interest_reversal'
  | 'dunning_charge_reversal';

export interface InvoiceSettlementResponse {
  id: string;
  type: InvoiceSettlementType | string;
  amount: number;
  currency: string;
  occurredAt: string;
  source: string;
  processor?: string | null;
  externalId?: string | null;
  creditDocumentId?: string | null;
  relatedDocumentId?: string | null;
  note?: string | null;
  createdAt: string;
}

export interface BillingAuditLogResponse {
  id: string;
  process: string;
  level: string;
  message: string;
  invoiceId?: string;
  userId?: string;
  context: Record<string, unknown>;
  createdAt: string;
}

export interface PaginatedBillingAuditLogsResponse {
  items: BillingAuditLogResponse[];
  total: number;
  limit: number;
  offset: number;
}

export interface BillingStatisticsSeriesPoint {
  period: string;
  totalGross: number;
}

export interface BillingStatisticsSummary {
  series: BillingStatisticsSeriesPoint[];
  totalGross: number;
  paidCount: number;
  /** ISO 4217 code of the amounts (functional currency; invoices converted at their issue date). */
  currency?: string;
  unconverted?: BillingFxUnconvertedAmount[];
  from: string;
  to: string;
  groupBy: 'day' | 'month';
}

export interface BillingStatisticsByProductItem {
  planId: string;
  planName: string;
  totalGross: number;
}

export interface BillingStatisticsByProduct {
  items: BillingStatisticsByProductItem[];
  totalGross: number;
  currency?: string;
  unconverted?: BillingFxUnconvertedAmount[];
  from: string;
  to: string;
}

export interface BillingStatisticsByCountryItem {
  countryCode: string;
  countryName: string;
  totalGross: number;
}

export interface BillingStatisticsByCountry {
  items: BillingStatisticsByCountryItem[];
  totalGross: number;
  currency?: string;
  unconverted?: BillingFxUnconvertedAmount[];
  from: string;
  to: string;
}

/** Dunning money flows of one period (charges booked when collected). */
export interface BillingDunningStatisticsSeriesPoint {
  period: string;
  interestCollected: number;
  chargesCollected: number;
  collectionRecovered: number;
  collectionWrittenOff: number;
}

export type BillingDunningStatisticsTotals = Omit<BillingDunningStatisticsSeriesPoint, 'period'>;

/** Open receivables per dunning state today (snapshot; respects the customer filter, not the period). */
export interface BillingDunningLevelBucket {
  key: 'overdue' | 'level' | 'paused' | 'in_collection';
  /** Set for `level` buckets. */
  level: number | null;
  count: number;
  amount: number;
}

/** `GET admin/billing/statistics/dunning`. */
export interface BillingDunningStatistics {
  series: BillingDunningStatisticsSeriesPoint[];
  totals: BillingDunningStatisticsTotals;
  byLevel: BillingDunningLevelBucket[];
  levelCount: number;
  /** ISO 4217 code of every amount (functional currency). */
  currency?: string;
  unconverted?: BillingFxUnconvertedAmount[];
  from: string;
  to: string;
  groupBy: 'day' | 'month';
}

export interface AdminBillingStatisticsParams {
  from?: string;
  to?: string;
  groupBy?: 'day' | 'month';
  userId?: string;
}

export interface AdminOpenOverdueListParams {
  limit?: number;
  offset?: number;
  search?: string;
  userId?: string;
}

export interface ManualInvoiceLineItemDto {
  description: string;
  quantity: number;
  unitPriceNet: number;
  taxCategory?: TaxCategory;
  /** Article position: issuing the invoice raises an inventory withdrawal request for `quantity`. */
  inventoryArticleId?: string | null;
  /** Cost accounting: explicit cost center (internal, never printed). */
  costCenterId?: string | null;
}

export interface CreateManualInvoiceDto {
  userId: string;
  subscriptionId?: string;
  lineItems: ManualInvoiceLineItemDto[];
  currency?: string;
  /** Optional document note (max 2000 characters). */
  note?: string | null;
  /** The customer's references; omitted: the subscription's. */
  customerReferences?: CustomerReferencesInput;
}

export interface UpdateManualInvoiceDto {
  lineItems: ManualInvoiceLineItemDto[];
  /** Omitted keeps the stored note; null or blank removes it. */
  note?: string | null;
  /** Omitted keeps the stored references; an object replaces them. */
  customerReferences?: CustomerReferencesInput;
}

/** Optional note printed on the credit note (void document). */
export interface VoidInvoiceDto {
  note?: string | null;
  /** Email the credit note right away (server default `true`). */
  notifyCustomer?: boolean;
}

/** Payment terms (`dueInDays`) and delivery terms; omitted / null values inherit (plan → global default). */
export interface IssueManualInvoiceDto extends Omit<DocumentTermsInput, 'paymentDueDays'> {
  dueInDays?: number | null;
  /** Email the invoice right away (server default `true`). */
  notifyCustomer?: boolean;
}

export interface ManualInvoiceDetailResponse extends InvoiceDetailResponse {
  userId: string;
  userEmail?: string;
  /** Delivery state, as on `AdminInvoiceListItem`. */
  sentAt?: string | null;
  sentVia?: DocumentDeliveryChannel | null;
  voidDocumentSentAt?: string | null;
  voidDocumentSentVia?: DocumentDeliveryChannel | null;
  canSend?: boolean;
  canSendCreditNote?: boolean;
  /** Cost accounting (admin only): explicit cost center per line, in line order. */
  lineCostCenterIds?: Array<string | null>;
  /** Hold state of a draft created for an accepted offer, as on `AdminInvoiceListItem`. */
  offerId?: string | null;
  heldForOffer?: boolean;
  scheduledIssueAt?: string | null;
}

export interface AdminCustomerProfileListItem {
  id: string;
  userId: string;
  customerNumber: string;
  userEmail?: string;
  firstName?: string;
  lastName?: string;
  company?: string;
  customerType?: CustomerType | null;
  vatId?: string | null;
  vatIdValidationStatus?: VatIdValidationStatus;
  vatIdValidatedAt?: string | null;
  vatIdValidationSource?: VatIdValidationSource | null;
  email?: string;
  country?: string;
  /** Stored billing currency; `null` = tenant default. */
  billingCurrency?: string | null;
  /** Currency the customer is billed in (stored value, else tenant default, else EUR). */
  effectiveCurrency?: string;
  isComplete: boolean;
  stripeCustomerId?: string;
  trustScore?: number;
  trustLevel?: CustomerTrustLevel;
  trustScoreUpdatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedAdminCustomerProfilesResponse {
  items: AdminCustomerProfileListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface CreateAdminCustomerProfileDto extends CustomerProfileDto {
  userId: string;
}

export interface AdminOfferProfileCounts {
  draft: number;
  archived: number;
  accepted: number;
  declined: number;
  expired: number;
  revoked: number;
}

export interface AdminCustomerProfileDetail extends CustomerProfileResponse {
  userEmail?: string;
  isComplete: boolean;
  numberScope: string;
  datevDebtorNumber?: number | null;
  trustScore?: number;
  trustLevel?: CustomerTrustLevel;
  trustScoreUpdatedAt?: string;
  offerCounts?: AdminOfferProfileCounts;
  /** Admin-only encrypted custom key/value map; never present on customer profile responses. */
  customData: Record<string, string>;
}

export interface AddCustomerProfileCustomDataDto {
  key: string;
  value: string;
}

export interface UpdateCustomerProfileCustomDataDto {
  value: string;
}

export type CustomerTrustLevel = 'green' | 'yellow' | 'red';

export interface CustomerTrustScoreFactor {
  id: string;
  label: string;
  description: string;
  points: number;
  source: string;
  metadata?: Record<string, unknown>;
  /** Highest level reachable while the factor applies (e.g. `red` for a locked account). */
  capLevel?: CustomerTrustLevel;
}

export interface CustomerTrustScoreDetail {
  profileId: string;
  userId: string;
  score: number;
  level: CustomerTrustLevel;
  baseScore: number;
  factors: CustomerTrustScoreFactor[];
  computedAt: string;
  sources: string[];
}

export type DatevExportScope = 'tenant' | 'unified';

export type DatevExportStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface BillingCapabilitiesResponse {
  datevExportEnabled: boolean;
  unifiedExportAllowed: boolean;
  globalViewsAllowed: boolean;
  viewableTenants: string[];
  fileSigningEnabled: boolean;
  /** Accounting enabled with its prerequisites. */
  accountingEnabled: boolean;
  /** Entity-wide accounting functions (global views tenant). */
  accountingGlobalAccess: boolean;
  accountingCountry: string | null;
  /** Env prerequisites missing for accounting (empty when enabled or not requested). */
  accountingMissingPrerequisites: string[];
  /** Selectable e-invoice formats. */
  einvoiceFormats: BillingEinvoiceFormatOption[];
  /** Issuer default e-invoice format. */
  einvoiceDefaultFormat: string;
  /** Documents can be sent as letters (postal provider configured for the tenant). Absent on older backends. */
  postalDelivery?: PostalDeliveryCapability;
}

export interface BillingEinvoiceFormatOption {
  format: string;
  label: string;
}

export interface AdminDatevExportListItem {
  id: string;
  scope: DatevExportScope;
  tenantId: string;
  periodYear: number;
  periodMonth: number;
  status: DatevExportStatus;
  fileName?: string;
  bookingCount: number;
  invoiceCount: number;
  debtorCount: number;
  includedTenantIds?: string[];
  errorMessage?: string;
  triggeredBy?: string;
  startedAt?: string;
  completedAt?: string;
  createdAt: string;
}

export interface QueuedDatevExport {
  clientId: string;
  scope: DatevExportScope;
  periodYear: number;
  periodMonth: number;
  queuedAt: string;
}

export interface AdminDatevExportQueuedListItem {
  kind: 'queued';
  id: string;
  scope: DatevExportScope;
  periodYear: number;
  periodMonth: number;
}

export type AdminDatevExportListEntry = AdminDatevExportListItem | AdminDatevExportQueuedListItem;

export function isQueuedDatevExportEntry(entry: AdminDatevExportListEntry): entry is AdminDatevExportQueuedListItem {
  return 'kind' in entry && entry.kind === 'queued';
}

export interface PaginatedAdminDatevExportsResponse {
  items: AdminDatevExportListItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface AdminDatevExportListParams {
  limit?: number;
  offset?: number;
  year?: number;
  scope?: DatevExportScope;
  search?: string;
  viewTenantId?: string;
}

export interface TriggerDatevExportDto {
  year: number;
  month: number;
  scope?: DatevExportScope;
  viewTenantId?: string;
  force?: boolean;
}

export type AdminFileManagerView = 'tenant' | 'unified';

export type AdminFileManagerEntryType = 'file' | 'directory';

export interface AdminFileManagerEntry {
  name: string;
  path: string;
  type: AdminFileManagerEntryType;
  size?: number;
  contentType?: string;
  scope?: string;
  updatedAt?: string;
  id?: string;
  shas?: { short: string; long: string };
  contentHashes?: { md5: string; sha1: string; sha256: string; sha512: string };
  byteSize?: number;
  signature?: {
    status: 'signed' | 'pending';
    alg?: string;
    version?: string;
    value?: string;
    signedAt?: string;
    tenantId?: string;
  };
}

export interface AdminFileManagerListResponse {
  path: string;
  view: AdminFileManagerView;
  viewTenantId?: string;
  entries: AdminFileManagerEntry[];
}

export interface AdminFileManagerListParams {
  path?: string;
  view?: AdminFileManagerView;
  viewTenantId?: string;
}

export type AdminFileVerifyVerdict = 'authentic' | 'unknown' | 'unsigned' | 'signing_disabled';

export interface AdminFileVerifyMatch {
  id: string;
  shas: { short: string; long: string };
  tenantId: string;
  scope: string;
  storageKey: string;
  virtualPath: string;
  signature?: {
    status: 'signed' | 'pending';
    alg?: string;
    version?: string;
    value?: string;
    signedAt?: string;
    tenantId?: string;
  };
}

export interface AdminFileVerifyResponse {
  verdict: AdminFileVerifyVerdict;
  contentSha256?: string;
  match?: AdminFileVerifyMatch;
}

export interface TriggerDatevExportResponse {
  queued: boolean;
  scope: DatevExportScope;
  year: number;
  month: number;
}

/** Stored provider price of one plan variant (GET /service-plan-prices/:planId, administrators only; EUR, net). */
export interface ServicePlanPriceVariant {
  providerId: string;
  region: string;
  serverType: string;
  /** Monthly provider price without margins. */
  basePrice: number;
  /** Price per billing period including the plan's margins. */
  periodPrice: number;
  /** Provider list price in `providerCurrency`. */
  providerPrice: number | null;
  providerCurrency: string | null;
  isAvailable: boolean;
  /** False when only existing subscriptions use the variant. */
  isOrderable: boolean;
  /** Day (YYYY-MM-DD) of the last run that confirmed the price. */
  runDate: string;
}

/** What the next daily price recalculation would change on a plan (GET /service-plan-prices/changes). */
export interface ServicePlanPriceChange {
  planId: string;
  planName: string;
  oldBasePrice: number | null;
  newBasePrice: number | null;
  oldPeriodPriceNet: number;
  newPeriodPriceNet: number;
  variants: Array<{
    providerId: string;
    region: string;
    serverType: string;
    /** Null: not priced yet. */
    oldBasePrice: number | null;
    newBasePrice: number;
    isAvailable: boolean;
    isOrderable: boolean;
  }>;
  subscriptions: Array<{
    subscriptionId: string;
    subscriptionNumber?: string;
    currency: string;
    oldPeriodPriceNet: number;
    newPeriodPriceNet: number;
  }>;
}
