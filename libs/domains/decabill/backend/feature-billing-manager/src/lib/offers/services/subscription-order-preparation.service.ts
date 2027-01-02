import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Injectable, Optional } from '@nestjs/common';

import {
  CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY,
  CustomerCloudAccountMode,
  type SubscriptionPriceVariant,
  normalizeCustomerCloudAccountMode,
} from '../../cloud-accounts/constants/customer-cloud.constants';
import type { CustomerCloudAccountEntity } from '../../cloud-accounts/entities/customer-cloud-account.entity';
import { CustomerCloudAccountsService } from '../../cloud-accounts/services/customer-cloud-accounts.service';
import { CustomerCloudCredentialsService } from '../../cloud-accounts/services/customer-cloud-credentials.service';
import {
  addonPricingViewFor,
  ignoresInfrastructureBase,
  planPricingViewFor,
  priceVariantOf,
} from '../../cloud-accounts/utils/customer-cloud-pricing.utils';
import type { CreateSubscriptionDto } from '../../dto/create-subscription.dto';
import type { AddonEntity } from '../../entities/addon.entity';
import { BillingIntervalType, type ServicePlanEntity } from '../../entities/service-plan.entity';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../../repositories/service-types.repository';
import { AddonChildrenService } from '../../services/addon-children.service';
import { AddonOrderingService } from '../../services/addon-ordering.service';
import { AddonRuntimeGuardService } from '../../services/addon-runtime-guard.service';
import { AddonService } from '../../services/addon.service';
import { AvailabilityService } from '../../services/availability.service';
import { CustomerProfilesService } from '../../services/customer-profiles.service';
import { IntegratedStackRegistryService } from '../../services/integrated-stack-registry.service';
import { InvoiceTaxContextService } from '../../services/invoice-tax-context.service';
import { OsImageSelectionService } from '../../services/os-image-selection.service';
import { PlanInfrastructurePriceService } from '../../services/plan-infrastructure-price.service';
import { PricingService } from '../../services/pricing.service';
import { ProviderCatalogDispatchService } from '../../services/provider-catalog-dispatch.service';
import { ProviderRegistryService } from '../../services/provider-registry.service';
import { ProviderServerTypesService } from '../../services/provider-server-types.service';
import { ScriptService } from '../../services/script.service';
import { NO_START_RATES, type OrderStartRates, StartRatesService } from '../../services/start-rates.service';
import { SubscriptionCurrencyPricingService } from '../../services/subscription-currency-pricing.service';
import { TaxCalculationService } from '../../services/tax-calculation.service';
import { assertAddonConfigsMatchSelection, assertAddonConfigsValid } from '../../utils/addon-config.utils';
import { convertAddonPriceToPlanPeriod } from '../../utils/addon-pricing.util';
import { validateConfigSchema } from '../../utils/config-validation.utils';
import { roundCurrencyAmount } from '../../utils/currency-amount.util';
import {
  applyIntegratedStackOrderHooks,
  canonicalizeOrderServiceInConfig,
  provisioningServiceAllowlist,
} from '../../utils/integrated-stack-order.utils';
import {
  OS_IMAGE_CONFIG_KEY,
  OS_IMAGE_PROVIDER_REF_CONFIG_KEY,
  readRequestedOsImage,
  stripOsImageFromRequestedConfig,
  stripOsImageInternalKeysFromConfig,
} from '../../utils/os-image.utils';
import { resolvePlanTaxCategory } from '../../utils/plan-tax.utils';
import { enrichPricingWithTax } from '../../utils/pricing-tax.utils';
import { isProviderUsable, resolveOrderProvider } from '../../utils/provider-availability.utils';
import { fallbackServerTypeOf } from '../../utils/provider-defaults.utils';
import { normalizeStoredProviderDefaults } from '../../utils/provider-env-defaults.utils';
import {
  mirrorGeographyInConfig,
  readRequestedGeography,
  resolveDefaultGeographyForProvider,
  resolveProvisioningRegion,
  stripGeographyByProviderFromConfig,
  stripGeographyFromRequestedConfig,
} from '../../utils/provider-location.utils';
import {
  assertProviderAllowed,
  resolvePlanAllowedProviders,
  resolveServiceTypeAllowedProviders,
  stripProviderFromRequestedConfig,
} from '../../utils/provider-selection.utils';
import {
  assertServerTypeAllowed,
  normalizeAllowedServerTypes,
  resolveDefaultServerTypeForProvider,
  stripServerTypeByProviderFromConfig,
  stripServerTypeFromRequestedConfig,
} from '../../utils/provider-server-type.utils';
import { stripPlatformControlledConfig } from '../../utils/requested-config.utils';
import {
  applyResolvedProvisioningSelectionToConfig,
  resolveOrderProvisioningSelection,
} from '../../utils/scripts/plan-provisioning-options.utils';
import { normalizeProvisioningService } from '../../utils/scripts/script-dispatch.utils';
import {
  BILLING_BASE_PRICE_CONFIG_KEY,
  BILLING_FIRST_BASE_PRICE_CONFIG_KEY,
  extractBillingBasePriceOverride,
  extractFirstBillingBasePrice,
  resolvePeriodTotalPrice,
  resolveSubscriptionBillingBaseOverride,
} from '../../utils/server-type-billing.utils';

export interface PreparedPlanOrderResult {
  effectiveConfig: Record<string, unknown>;
  addonIds: string[];
  addonConfigs?: Record<string, Record<string, string>>;
  pricingSnapshot: Record<string, unknown>;
  planName: string;
  unitLabel: string;
  availabilityCheckedAt: Date | null;
  periodTotalPrice: number;
  description: string;
}

export interface PreparedPlanOrderAvailability {
  isAvailable: boolean;
  reason?: string;
  alternatives?: Record<string, unknown>;
}

export type PreparedPlanOrderContext = PreparedPlanOrderResult & {
  plan: ServicePlanEntity;
  selectedAddons: AddonEntity[];
  /** Price set of the order (`customer_cloud` when the service runs in the customer's own cloud account). */
  priceVariant?: SubscriptionPriceVariant;
  /** Customer cloud account the service runs in (null: platform infrastructure). */
  customerCloudAccountId?: string | null;
  /** Plan / addons priced for `priceVariant` (pricing views; never persisted). */
  pricingPlan?: ServicePlanEntity;
  pricingAddons?: AddonEntity[];
  sanitizedRequested: Record<string, unknown>;
  periodUnitPriceNet: number;
  availability: PreparedPlanOrderAvailability | null;
  billingOnly: boolean;
};

export interface PrepareForUserOptions {
  /** When true (default), throws on availability failure instead of returning availability metadata. */
  throwOnUnavailable?: boolean;
  /** Optional line description override (offer plan_template lines). */
  lineDescription?: string;
  /**
   * Offers only: admins may put deactivated plans into an offer on purpose (the offer editor lists every plan, e.g.
   * retired or private plans for a single customer). Self-service orders and backorder retries leave this unset and
   * get a 400 for a deactivated plan.
   */
  allowInactivePlan?: boolean;
  /**
   * Offer lines priced before the customer picked a cloud account: the customer cloud price set applies, the
   * account is chosen at acceptance (no platform availability check: the service will not run in the platform).
   */
  customerCloudPending?: boolean;
}

/** Part of an offer line's pricing snapshot: what the subscription costs at its start (net, offer currency). */
export interface OfferStartPrices {
  /** Frozen for the subscription the accepted line creates. */
  startRates: OrderStartRates;
  /** All setup fees, charged once. */
  setupNet: number;
  /** Price per period during the first interval incl. add-ons; null: the regular price. */
  firstPeriodPriceNet: number | null;
}

@Injectable()
export class SubscriptionOrderPreparationService {
  constructor(
    private readonly customerProfilesService: CustomerProfilesService,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly serviceTypesRepository: ServiceTypesRepository,
    private readonly addonService: AddonService,
    private readonly availabilityService: AvailabilityService,
    private readonly scriptService: ScriptService,
    private readonly providerServerTypesService: ProviderServerTypesService,
    private readonly pricingService: PricingService,
    private readonly taxCalculationService: TaxCalculationService,
    private readonly invoiceTaxContextService: InvoiceTaxContextService,
    private readonly providerCatalogDispatchService: ProviderCatalogDispatchService,
    private readonly providerRegistry: ProviderRegistryService,
    private readonly addonChildren: AddonChildrenService,
    private readonly planPrices: PlanInfrastructurePriceService,
    @Optional() private readonly subscriptionCurrencyPricing?: SubscriptionCurrencyPricingService,
    @Optional() private readonly osImageSelection?: OsImageSelectionService,
    @Optional() private readonly integratedStackRegistry?: IntegratedStackRegistryService,
    @Optional() private readonly runtimeGuard?: AddonRuntimeGuardService,
    @Optional() private readonly cloudAccounts?: CustomerCloudAccountsService,
    @Optional() private readonly cloudCredentials?: CustomerCloudCredentialsService,
    @Optional() private readonly startRates?: StartRatesService,
    @Optional() private readonly ordering?: AddonOrderingService,
  ) {}

  /**
   * Pricing of a prepared plan order in another currency than EUR (offer plan lines in the offer currency): plan price
   * per period from the subscription currency pricing (explicit plan price, else EUR at today's rate; a server type
   * base is derived), addon prices in the currency, totals and tax in the currency. `basePrice` / margins stay the
   * internal EUR figures. EUR: the prepared values unchanged.
   *
   * @throws CurrencyPriceUnavailableException (400) when a price needs an exchange rate and none exists.
   */
  async priceInCurrency(
    prepared: PreparedPlanOrderContext,
    userId: string,
    currency: string,
  ): Promise<{ pricingSnapshot: Record<string, unknown>; periodUnitPriceNet: number; periodTotalPrice: number }> {
    const code = normalizeCurrency(currency);

    if (code === DEFAULT_CURRENCY) {
      return {
        pricingSnapshot: prepared.pricingSnapshot,
        periodUnitPriceNet: prepared.periodUnitPriceNet,
        periodTotalPrice: prepared.periodTotalPrice,
      };
    }

    if (!this.subscriptionCurrencyPricing) {
      throw new BadRequestException(`Plan prices in ${code} are not available`);
    }

    const plan = prepared.pricingPlan ?? prepared.plan;
    const eurBase = await resolveSubscriptionBillingBaseOverride(
      [{ configSnapshot: prepared.effectiveConfig, serviceType: plan.serviceType ?? undefined }],
      plan,
      this.providerServerTypesService,
    );
    const planNet = await this.subscriptionCurrencyPricing.planPeriodNet({ currency: code, plan, eurBase });
    const addonLines: Array<{ addonId: string; name: string; periodPrice: number }> = [];

    for (const addon of prepared.pricingAddons ?? prepared.selectedAddons) {
      addonLines.push({
        addonId: addon.id,
        name: addon.name,
        periodPrice: await this.subscriptionCurrencyPricing.addonPeriodPrice(addon, plan, code),
      });
    }

    const addonsTotal = roundCurrencyAmount(
      addonLines.reduce((sum, line) => sum + line.periodPrice, 0),
      code,
    );
    const grandTotal = roundCurrencyAmount(planNet + addonsTotal, code);
    const taxContext = await this.invoiceTaxContextService.resolveForUser(userId);
    const computeOptions = {
      taxTreatment: taxContext.treatment,
      forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
    };
    const taxCategory = resolvePlanTaxCategory(plan);
    const compute = (net: number) =>
      this.taxCalculationService.computeLines(
        [{ description: 'Subscription period', quantity: 1, unitPriceNet: net, taxCategory }],
        computeOptions,
      );
    const totals = compute(grandTotal);

    return {
      pricingSnapshot: {
        ...prepared.pricingSnapshot,
        currency: code,
        totalPrice: planNet,
        addonLines,
        addonsTotal,
        grandTotal,
        taxTotal: totals.taxTotal,
        totalGross: totals.totalGross,
        taxRate: totals.lines[0]?.taxRate ?? 0,
        taxCategory,
        periodUnitPriceNet: grandTotal,
      },
      periodUnitPriceNet: grandTotal,
      periodTotalPrice: compute(planNet).totalGross,
    };
  }

  /**
   * Setup fees and first rates for the pricing snapshot of an offer line (`pricingSnapshot` in the offer currency).
   * `negotiated` replaces the plan's own amounts.
   */
  async startPricesForOffer(
    prepared: PreparedPlanOrderContext,
    pricingSnapshot: Record<string, unknown>,
    currency: string,
    negotiated: { setupFeeNet?: number | null; firstPeriodNet?: number | null } = {},
  ): Promise<OfferStartPrices> {
    const plan = prepared.pricingPlan ?? prepared.plan;
    const oneTime = plan.billingIntervalType === BillingIntervalType.ONCE;

    if (oneTime && (negotiated.setupFeeNet != null || negotiated.firstPeriodNet != null)) {
      throw new BadRequestException('One-time plans have a single price: no setup fee or first price');
    }

    const totals = await this.startRates?.orderTotals({
      plan,
      eurBase: await resolveSubscriptionBillingBaseOverride(
        [{ configSnapshot: prepared.effectiveConfig, serviceType: plan.serviceType ?? undefined }],
        plan,
        this.providerServerTypesService,
      ),
      eurFirstBase: extractFirstBillingBasePrice(prepared.effectiveConfig),
      addons: prepared.pricingAddons ?? prepared.selectedAddons,
      regular: {
        plan: Number(pricingSnapshot['totalPrice'] ?? 0),
        addons: (pricingSnapshot['addonLines'] ?? []) as Array<{ addonId: string; periodPrice: number | null }>,
      },
      currency: normalizeCurrency(currency),
      planRates: {
        ...(negotiated.setupFeeNet != null ? { setupNet: negotiated.setupFeeNet || null } : {}),
        ...(negotiated.firstPeriodNet != null ? { firstPeriodNet: negotiated.firstPeriodNet } : {}),
      },
    });

    return {
      startRates: { plan: totals?.plan ?? { ...NO_START_RATES }, addons: totals?.addons ?? {} },
      setupNet: totals?.setupNet ?? 0,
      firstPeriodPriceNet: totals?.firstNet ?? null,
    };
  }

  /** Secrets for one use (transfer codes of domains) cannot wait in an offer until it is accepted. */
  assertOfferable(prepared: PreparedPlanOrderContext): void {
    const { effectiveConfig: config } = prepared;
    const provider = typeof config['provider'] === 'string' ? config['provider'] : null;

    if (this.ordering?.forProvider(provider)?.secretConfigKeys.some((key) => config[key])) {
      throw new BadRequestException(
        'Domain transfers cannot be offered: the customer orders them with the transfer code',
      );
    }
  }

  /** The plan of an offer line (inactive plans included). */
  async planForOfferLine(planId: string): Promise<ServicePlanEntity> {
    return await this.servicePlansRepository.findByIdOrThrow(planId);
  }

  /** Customer cloud account mode of a plan (offer lines decide their price set from it). */
  async customerCloudModeOf(planId: string): Promise<CustomerCloudAccountMode> {
    return normalizeCustomerCloudAccountMode(
      (await this.servicePlansRepository.findByIdOrThrow(planId)).customerCloudAccountMode,
    );
  }

  /**
   * Validates the account an employee recommends for a customer cloud offer line (one of the customer's valid, active
   * accounts of the plan's service type and providers). Null clears.
   */
  async assertRecommendedCloudAccount(
    userId: string,
    plan: ServicePlanEntity,
    accountId: string | null | undefined,
  ): Promise<string | null> {
    if (!accountId) {
      return null;
    }

    if (!this.cloudAccounts || !plan.serviceTypeId) {
      throw new BadRequestException('Customer cloud accounts are not available');
    }

    const serviceType = await this.serviceTypesRepository.findByIdOrThrow(plan.serviceTypeId);

    return (
      await this.cloudAccounts.resolveForOrder({
        userId,
        accountId,
        serviceTypeId: serviceType.id,
        allowedProviders: resolvePlanAllowedProviders(plan, serviceType),
      })
    ).id;
  }

  private requireCloudCredentials(): CustomerCloudCredentialsService {
    if (!this.cloudCredentials) {
      throw new BadRequestException('Customer cloud accounts are not available');
    }

    return this.cloudCredentials;
  }

  async prepareForUser(
    userId: string,
    dto: CreateSubscriptionDto,
    options?: PrepareForUserOptions,
  ): Promise<PreparedPlanOrderContext> {
    const throwOnUnavailable = options?.throwOnUnavailable !== false;
    const profile = await this.customerProfilesService.getByUserId(userId);

    if (!this.customerProfilesService.isProfileComplete(profile)) {
      throw new BadRequestException(
        'Customer billing profile must be complete before ordering. Please complete your profile.',
      );
    }

    const plan = await this.servicePlansRepository.findByIdOrThrow(dto.planId);

    if (!plan.isActive && options?.allowInactivePlan !== true) {
      throw new BadRequestException('This plan is no longer available for ordering');
    }

    if (!plan.serviceTypeId) {
      return this.prepareBillingOnlyPlan(userId, plan, dto, options?.lineDescription);
    }

    return this.prepareServiceTypePlan(
      userId,
      plan,
      dto,
      throwOnUnavailable,
      options?.lineDescription,
      options?.customerCloudPending === true,
    );
  }

  private async prepareBillingOnlyPlan(
    userId: string,
    plan: ServicePlanEntity,
    dto: CreateSubscriptionDto,
    lineDescription?: string,
  ): Promise<PreparedPlanOrderContext> {
    const selectedAddonIds = [...new Set((dto.addonIds ?? []).filter(Boolean))];

    if (selectedAddonIds.length > 0) {
      throw new BadRequestException('Addons are not supported for plans without a service type');
    }

    // Nothing is provisioned, so nothing can be backordered: the backorder preference is ignored, not rejected
    // (order forms send it by default; the subscription is stored without it).

    const taxContext = await this.invoiceTaxContextService.resolveForUser(userId);
    const taxCategory = resolvePlanTaxCategory(plan);
    const planPricing = this.pricingService.calculate(plan);
    const taxed = enrichPricingWithTax(planPricing, taxCategory, this.taxCalculationService, {
      taxTreatment: taxContext.treatment,
      forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
    });
    const periodTotalPrice = await resolvePeriodTotalPrice(
      plan,
      this.pricingService,
      this.taxCalculationService,
      this.providerServerTypesService,
      {
        computeOptions: {
          taxTreatment: taxContext.treatment,
          forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
        },
      },
    );

    return {
      effectiveConfig: {},
      addonIds: [],
      addonConfigs: undefined,
      pricingSnapshot: {
        basePrice: planPricing.basePrice,
        marginPercent: planPricing.marginPercent,
        marginFixed: planPricing.marginFixed,
        totalPrice: planPricing.totalPrice,
        addonLines: [],
        addonsTotal: 0,
        grandTotal: planPricing.totalPrice,
        taxTotal: taxed.taxTotal,
        totalGross: taxed.totalGross,
        taxRate: taxed.taxRate,
        taxCategory,
      },
      planName: plan.name,
      unitLabel: resolvePlanUnitLabel(plan),
      availabilityCheckedAt: null,
      periodTotalPrice,
      description: lineDescription?.trim() || plan.name,
      plan,
      selectedAddons: [],
      sanitizedRequested: {},
      periodUnitPriceNet: planPricing.totalPrice,
      availability: null,
      billingOnly: true,
    };
  }

  private async prepareServiceTypePlan(
    userId: string,
    plan: ServicePlanEntity,
    dto: CreateSubscriptionDto,
    throwOnUnavailable: boolean,
    lineDescription?: string,
    customerCloudPending = false,
  ): Promise<PreparedPlanOrderContext> {
    const serviceType = await this.serviceTypesRepository.findByIdOrThrow(plan.serviceTypeId!);
    // Server-authoritative: plan-mandatory addons and mandatory child addons (of selected addons and of the
    // chosen provisioning option) are always included, whatever the client sent.
    const expansion = await this.addonChildren.expandPlanOrderAddons({
      plan,
      requestedAddonIds: dto.addonIds,
      requestedConfig: dto.requestedConfig,
      addonsSupported: await this.addonService.orderProviderSupportsAddons(
        plan.serviceTypeId!,
        dto.requestedConfig,
        plan,
      ),
    });
    const { compatible: selectedAddons } = await this.addonService.resolveOrderAddonSelection(
      plan.serviceTypeId!,
      expansion.allowedIds,
      expansion.addonIds,
      dto.requestedConfig,
      plan,
    );

    // Runtime guards: required modules must be part of the compatible selection, module guards may refuse.
    await this.runtimeGuard?.assertSelectionCanActivate({ addons: selectedAddons, phase: 'order', userId });

    const compatibleAddonIds = new Set(selectedAddons.map((addon) => addon.id));
    const filteredAddonConfigs =
      dto.addonConfigs == null
        ? undefined
        : Object.fromEntries(Object.entries(dto.addonConfigs).filter(([addonId]) => compatibleAddonIds.has(addonId)));

    assertAddonConfigsMatchSelection([...compatibleAddonIds], filteredAddonConfigs);
    assertAddonConfigsValid(selectedAddons, filteredAddonConfigs);

    const allowCustomerLocationSelection = plan.allowCustomerLocationSelection === true;
    const allowCustomerServerTypeSelection = plan.allowCustomerServerTypeSelection === true;
    const allowCustomerProviderSelection = plan.allowCustomerProviderSelection === true;
    const allowCustomerOsImageSelection = plan.allowCustomerOsImageSelection === true;
    const customerConfig = stripPlatformControlledConfig(
      dto.requestedConfig,
      this.providerRegistry.getProviders?.() ?? [],
    );
    let sanitizedRequested = allowCustomerLocationSelection
      ? customerConfig
      : stripGeographyFromRequestedConfig(customerConfig);

    sanitizedRequested = allowCustomerServerTypeSelection
      ? sanitizedRequested
      : stripServerTypeFromRequestedConfig(sanitizedRequested);
    sanitizedRequested = allowCustomerProviderSelection
      ? sanitizedRequested
      : stripProviderFromRequestedConfig(sanitizedRequested);
    sanitizedRequested = allowCustomerOsImageSelection
      ? sanitizedRequested
      : stripOsImageFromRequestedConfig(sanitizedRequested);

    // Customer cloud account (server-authoritative): prohibited plans drop it, required plans need one; the account
    // must belong to the customer, be valid and active, cover the service type and use a provider of the plan.
    const customerCloudMode = normalizeCustomerCloudAccountMode(plan.customerCloudAccountMode);
    const requestedAccountId =
      typeof sanitizedRequested[CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY] === 'string'
        ? (sanitizedRequested[CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY] as string).trim()
        : '';

    sanitizedRequested = { ...sanitizedRequested };
    delete sanitizedRequested[CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY];

    let customerCloudAccount: CustomerCloudAccountEntity | null = null;

    if (customerCloudMode !== CustomerCloudAccountMode.PROHIBITED && requestedAccountId) {
      if (!this.cloudAccounts) {
        throw new BadRequestException('Customer cloud accounts are not available');
      }

      customerCloudAccount = await this.cloudAccounts.resolveForOrder({
        userId,
        accountId: requestedAccountId,
        serviceTypeId: serviceType.id,
        allowedProviders: resolvePlanAllowedProviders(plan, serviceType),
      });

      // The account decides the provider (a plan with provider selection offers it; a pinned plan must match).
      if (allowCustomerProviderSelection) {
        sanitizedRequested['provider'] = customerCloudAccount.providerId;
      }
    } else if (customerCloudMode === CustomerCloudAccountMode.REQUIRED && !customerCloudPending) {
      throw new BadRequestException('This plan runs in your own cloud account: choose one of your cloud accounts');
    }

    const pendingCustomerCloud =
      customerCloudPending && !customerCloudAccount && customerCloudMode !== CustomerCloudAccountMode.PROHIBITED;
    const baseConfig = plan.providerConfigDefaults ?? {};
    const effectiveConfig: Record<string, unknown> = {
      ...(baseConfig || {}),
      ...sanitizedRequested,
    };

    stripServerTypeByProviderFromConfig(effectiveConfig);
    stripGeographyByProviderFromConfig(effectiveConfig);
    // The image (and its provider reference) is resolved server-side below; plan defaults only preselect.
    stripOsImageInternalKeysFromConfig(effectiveConfig);
    delete effectiveConfig[OS_IMAGE_CONFIG_KEY];

    try {
      const selection = resolveOrderProvisioningSelection(baseConfig, sanitizedRequested);

      applyResolvedProvisioningSelectionToConfig(effectiveConfig, selection);
    } catch (error) {
      throw new BadRequestException((error as Error).message);
    }

    if (allowCustomerProviderSelection) {
      const requestedProvider =
        typeof sanitizedRequested['provider'] === 'string' ? sanitizedRequested['provider'].trim() : '';

      if (requestedProvider) {
        const allowedError = assertProviderAllowed(requestedProvider, resolvePlanAllowedProviders(plan, serviceType));

        if (allowedError) {
          throw new BadRequestException(allowedError);
        }
      }
    }

    const ordering = this.ordering?.forProvider(resolveServiceTypeAllowedProviders(serviceType)[0]) ?? null;

    // Registrars differ in what they offer: without a choice of the customer, the first one that offers the domain.
    if (ordering && allowCustomerProviderSelection && !sanitizedRequested['provider']) {
      const chosen = await ordering.chooseProvider(
        plan,
        resolvePlanAllowedProviders(plan, serviceType),
        sanitizedRequested,
      );

      if (chosen) {
        sanitizedRequested['provider'] = chosen;
      }
    }

    const provider = resolveOrderProvider(serviceType, plan, sanitizedRequested);
    const primaryForProvisioningCheck = resolveServiceTypeAllowedProviders(serviceType)[0] ?? undefined;

    if (!provider && this.providerCatalogDispatchService.requiresProvisioning(primaryForProvisioningCheck)) {
      throw new BadRequestException('provider could not be resolved for this service type');
    }

    // Without a complete credential set the server could never be created: refuse before anything is charged.
    if (
      provider &&
      !customerCloudAccount &&
      !pendingCustomerCloud &&
      (ordering !== null || this.providerCatalogDispatchService.requiresProvisioning(provider)) &&
      !isProviderUsable(provider, serviceType)
    ) {
      throw new BadRequestException('The provider of this plan is currently not available');
    }

    if (provider) {
      effectiveConfig.provider = provider;
    }

    if (customerCloudAccount) {
      if (provider !== customerCloudAccount.providerId) {
        throw new BadRequestException('The selected cloud account uses a provider this plan does not offer');
      }

      effectiveConfig[CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY] = customerCloudAccount.id;

      // Plan defaults may reference resources of the platform account (e.g. a Hetzner firewall): not in the customer's.
      for (const key of this.providerRegistry.getProvider(provider)?.accountScopedConfigKeys ?? []) {
        delete effectiveConfig[key];
      }
    }

    if (this.providerCatalogDispatchService.requiresProvisioning(provider ?? undefined)) {
      const planDefaultGeo = resolveDefaultGeographyForProvider(baseConfig, provider);
      const requestedGeo = readRequestedGeography(sanitizedRequested);
      const geography = allowCustomerLocationSelection
        ? requestedGeo || planDefaultGeo || resolveProvisioningRegion({}, provider!)
        : planDefaultGeo || resolveProvisioningRegion({}, provider!);

      mirrorGeographyInConfig(effectiveConfig, geography);
    }

    const schemaForValidation =
      (provider ? this.providerRegistry.getProvider(provider)?.configSchema : undefined) ?? serviceType.configSchema;

    canonicalizeOrderServiceInConfig(effectiveConfig);

    const validationErrors = validateConfigSchema(schemaForValidation, effectiveConfig, {
      enumOverrides: this.integratedStackRegistry
        ? { service: provisioningServiceAllowlist(this.integratedStackRegistry) }
        : undefined,
    });

    if (validationErrors.length > 0) {
      throw new BadRequestException(validationErrors.join('; '));
    }

    if (this.providerCatalogDispatchService.requiresProvisioning(provider ?? undefined)) {
      const planDefaultServerType = resolveDefaultServerTypeForProvider(baseConfig, provider);
      const requestedServerType =
        typeof sanitizedRequested['serverType'] === 'string' ? sanitizedRequested['serverType'].trim() : '';

      if (allowCustomerServerTypeSelection) {
        const allowed = normalizeAllowedServerTypes(plan.allowedServerTypes);
        const resolvedServerType = String(
          requestedServerType || planDefaultServerType || fallbackServerTypeOf(provider),
        );
        const serverTypeError = assertServerTypeAllowed(resolvedServerType, allowed);

        if (serverTypeError) {
          throw new BadRequestException(serverTypeError);
        }

        effectiveConfig.serverType = resolvedServerType.trim();
      } else {
        effectiveConfig.serverType = planDefaultServerType ?? fallbackServerTypeOf(provider);
      }
    }

    // Stack order hooks: normalize the config and reject settings the stack could not start with (before anything is
    // charged). Unknown or no longer loaded stacks are rejected.
    if (this.integratedStackRegistry) {
      applyIntegratedStackOrderHooks(this.integratedStackRegistry, effectiveConfig, { assert: true });
    }

    const service = normalizeProvisioningService(effectiveConfig.service as string | undefined);

    if (service === 'custom') {
      const scriptId = effectiveConfig.scriptId as string | undefined;

      if (!scriptId?.trim()) {
        throw new BadRequestException('scriptId is required when service is custom');
      }

      const customTemplate = await this.scriptService.findByIdForProvisioning(scriptId.trim());
      const requestedEnv = (sanitizedRequested?.['env'] ?? effectiveConfig['env']) as
        | Record<string, unknown>
        | undefined;
      const resolvedCustomEnv = this.scriptService.resolveEnvironmentVariables(customTemplate, requestedEnv);

      effectiveConfig.env = resolvedCustomEnv;
    }

    // Catalog and availability of the order: the customer's own account (strict) or the platform defaults.
    const providerDefaults = customerCloudAccount
      ? this.requireCloudCredentials().providerDefaultsOfAccount(customerCloudAccount)
      : normalizeStoredProviderDefaults(serviceType.providerDefaults);
    const priceVariant = priceVariantOf(customerCloudAccount != null || pendingCustomerCloud);
    const pricingPlan = planPricingViewFor(plan, priceVariant);
    const pricingAddons = selectedAddons.map((addon) => addonPricingViewFor(addon, priceVariant));

    if (provider && ordering && !pendingCustomerCloud) {
      const prepared = await ordering.prepare({
        userId,
        plan,
        provider,
        providerDefaults,
        customerCloudAccountId: customerCloudAccount?.id ?? null,
        config: effectiveConfig,
      });

      Object.assign(effectiveConfig, prepared.config);

      if (prepared.price && plan.autoRecalculatePriceDaily === true && !ignoresInfrastructureBase(pricingPlan)) {
        effectiveConfig[BILLING_BASE_PRICE_CONFIG_KEY] = prepared.price.regular;

        if (prepared.price.first !== null) {
          effectiveConfig[BILLING_FIRST_BASE_PRICE_CONFIG_KEY] = prepared.price.first;
        }
      }
    }

    if (provider && this.providerCatalogDispatchService.requiresProvisioning(provider) && this.osImageSelection) {
      const resolvedOsImage = await this.osImageSelection.resolveOrderOsImage({
        plan,
        provider,
        providerDefaults,
        selection: {
          service: typeof effectiveConfig.service === 'string' ? effectiveConfig.service : service,
          scriptId: typeof effectiveConfig.scriptId === 'string' ? effectiveConfig.scriptId : null,
        },
        addons: selectedAddons,
        requestedOsImage: allowCustomerOsImageSelection ? readRequestedOsImage(sanitizedRequested) : null,
        region: resolveProvisioningRegion(effectiveConfig, provider),
        serverType: typeof effectiveConfig.serverType === 'string' ? effectiveConfig.serverType : null,
      });

      if (resolvedOsImage) {
        effectiveConfig[OS_IMAGE_CONFIG_KEY] = resolvedOsImage.osImage;
        effectiveConfig[OS_IMAGE_PROVIDER_REF_CONFIG_KEY] = resolvedOsImage.osImageProviderRef;
      }
    }

    if (provider && this.providerCatalogDispatchService.requiresProvisioning(provider)) {
      await this.planPrices.assertServerTypeOffered({
        plan,
        provider,
        region: resolveProvisioningRegion(effectiveConfig, provider),
        serverType: effectiveConfig.serverType as string | undefined,
        providerDefaults,
        priced: !ignoresInfrastructureBase(pricingPlan),
      });
    }

    // Frozen on the subscription: bills use this base until a price change flow moves it.
    const infrastructurePrice =
      provider &&
      this.providerCatalogDispatchService.requiresProvisioning(provider) &&
      !ignoresInfrastructureBase(pricingPlan)
        ? await this.planPrices.monthlyBase({
            plan,
            provider,
            region: resolveProvisioningRegion(effectiveConfig, provider),
            serverType: (effectiveConfig.serverType as string | undefined) ?? fallbackServerTypeOf(provider),
            providerDefaults,
          })
        : null;

    if (infrastructurePrice != null) {
      effectiveConfig[BILLING_BASE_PRICE_CONFIG_KEY] = infrastructurePrice;
    }

    const billingBasePrice = infrastructurePrice ?? extractBillingBasePriceOverride(effectiveConfig);
    let availabilityCheckedAt: Date | null = null;
    let availability: PreparedPlanOrderAvailability | null = null;

    if (provider && this.providerCatalogDispatchService.requiresProvisioning(provider) && !pendingCustomerCloud) {
      const region = resolveProvisioningRegion(effectiveConfig, provider);
      const serverType = (effectiveConfig.serverType as string | undefined) ?? fallbackServerTypeOf(provider);
      const availabilityResult = await this.availabilityService.checkAvailability(
        provider,
        region,
        serverType,
        providerDefaults,
      );

      availabilityCheckedAt = new Date();
      availability = {
        isAvailable: availabilityResult.isAvailable,
        reason: availabilityResult.reason,
        alternatives: availabilityResult.alternatives ?? {},
      };

      if (!availabilityResult.isAvailable) {
        if (throwOnUnavailable) {
          throw new BadRequestException(availabilityResult.reason || 'Configuration not available');
        }
      }
    }

    const taxContext = await this.invoiceTaxContextService.resolveForUser(userId);
    const taxCategory = resolvePlanTaxCategory(plan);
    const computeOptions = {
      taxTreatment: taxContext.treatment,
      forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
    };
    const planPricing = this.pricingService.calculate(pricingPlan, billingBasePrice ?? undefined);
    const addonLines = pricingAddons.map((addon) => ({
      addonId: addon.id,
      name: addon.name,
      periodPrice: convertAddonPriceToPlanPeriod(addon, plan),
    }));
    const addonsTotal =
      Math.round(pricingAddons.reduce((sum, addon) => sum + convertAddonPriceToPlanPeriod(addon, plan), 0) * 100) / 100;
    const grandTotal = Math.round((planPricing.totalPrice + addonsTotal) * 100) / 100;
    const taxed = enrichPricingWithTax(
      { ...planPricing, totalPrice: grandTotal },
      taxCategory,
      this.taxCalculationService,
      computeOptions,
    );
    const periodTotalPrice = await resolvePeriodTotalPrice(
      pricingPlan,
      this.pricingService,
      this.taxCalculationService,
      this.providerServerTypesService,
      {
        configSnapshot: effectiveConfig,
        serviceType,
        computeOptions,
      },
    );

    return {
      effectiveConfig,
      addonIds: selectedAddons.map((addon) => addon.id),
      addonConfigs: filteredAddonConfigs,
      pricingSnapshot: {
        basePrice: planPricing.basePrice,
        marginPercent: planPricing.marginPercent,
        marginFixed: planPricing.marginFixed,
        totalPrice: planPricing.totalPrice,
        addonLines,
        addonsTotal,
        grandTotal,
        taxTotal: taxed.taxTotal,
        totalGross: taxed.totalGross,
        taxRate: taxed.taxRate,
        taxCategory,
        priceVariant,
      },
      planName: plan.name,
      unitLabel: resolvePlanUnitLabel(plan),
      availabilityCheckedAt,
      periodTotalPrice,
      description: lineDescription?.trim() || plan.name,
      plan,
      selectedAddons,
      sanitizedRequested,
      periodUnitPriceNet: grandTotal,
      availability,
      billingOnly: false,
      priceVariant,
      customerCloudAccountId: customerCloudAccount?.id ?? null,
      pricingPlan,
      pricingAddons,
    };
  }
}

export function resolvePlanUnitLabel(
  plan: Pick<ServicePlanEntity, 'billingIntervalType' | 'billingIntervalValue'>,
): string {
  const value = plan.billingIntervalValue;
  const type = plan.billingIntervalType;

  if (value === 1) {
    return type;
  }

  const plural =
    type === BillingIntervalType.MONTH
      ? 'months'
      : type === BillingIntervalType.YEAR
        ? 'years'
        : type === BillingIntervalType.DAY
          ? 'days'
          : 'hours';

  return `${value} ${plural}`;
}
