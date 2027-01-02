import { DEFAULT_CURRENCY } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Injectable, Optional } from '@nestjs/common';

import {
  CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY,
  CustomerCloudAccountMode,
  type SubscriptionPriceVariant,
  normalizeCustomerCloudAccountMode,
} from '../cloud-accounts/constants/customer-cloud.constants';
import { CustomerCloudCredentialsService } from '../cloud-accounts/services/customer-cloud-credentials.service';
import {
  addonPricingViewFor,
  ignoresInfrastructureBase,
  planPricingViewFor,
  priceVariantOf,
} from '../cloud-accounts/utils/customer-cloud-pricing.utils';
import type { PricingPreviewDto } from '../dto/pricing-preview.dto';
import type { AddonEntity } from '../entities/addon.entity';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../repositories/service-types.repository';
import { convertAddonPriceToPlanPeriod } from '../utils/addon-pricing.util';
import { roundCurrencyAmount } from '../utils/currency-amount.util';
import { firstBillingPeriodFrom, firstPeriodDays } from '../utils/first-billing-period.util';
import { firstRateEnd } from '../utils/first-rate.util';
import { mergeOrderAddonIds } from '../utils/plan-addons.utils';
import { resolvePlanTaxCategory } from '../utils/plan-tax.utils';
import { enrichPricingWithTax } from '../utils/pricing-tax.utils';
import { resolveOrderProvider } from '../utils/provider-availability.utils';
import { normalizeStoredProviderDefaults } from '../utils/provider-env-defaults.utils';
import { readRequestedGeography } from '../utils/provider-location.utils';
import { resolvePlanAllowedProviders, resolveServiceTypeAllowedProviders } from '../utils/provider-selection.utils';
import { resolveDefaultServerTypeForProvider } from '../utils/provider-server-type.utils';

import { AddonChildrenService } from './addon-children.service';
import type { AddonInfrastructurePrice } from './addon-module-registry.service';
import { AddonOrderingService } from './addon-ordering.service';
import { AddonRuntimeGuardService } from './addon-runtime-guard.service';
import { AddonService } from './addon.service';
import { CustomerCatalogPricingService } from './customer-catalog-pricing.service';
import { InvoiceTaxContextService, type ResolvedInvoiceTaxContext } from './invoice-tax-context.service';
import { PlanInfrastructurePriceService } from './plan-infrastructure-price.service';
import { PricingService, type PricingResult } from './pricing.service';
import { StartRatesService } from './start-rates.service';
import { TaxCalculationService, type ComputeLinesOptions } from './tax-calculation.service';

export type PlanPricingPreviewRequest = { planId: string } & Pick<
  PricingPreviewDto,
  'requestedConfig' | 'addonIds' | 'customerCloud'
>;

/** Price of a first period that is shorter than a full one: charged by the day. */
export interface FirstPeriodPrice {
  /** End of the first period: from here on every period costs the full price. */
  endsAt: string;
  days: number;
  fullDays: number;
  totalNet: number;
  taxTotal: number;
  totalGross: number;
}

/** What an order costs at its start, next to the regular price of every later period (plan and add-ons, net and gross). */
export interface OrderStartPrices {
  /** Charged once with the first invoice; missing without setup fees. */
  setup?: StartPriceTotals;
  /** Price per period until `endsAt`; missing when the regular price applies from the start. */
  firstRate?: StartPriceTotals & { endsAt: string };
}

export interface StartPriceTotals {
  totalNet: number;
  taxTotal: number;
  totalGross: number;
}

/**
 * Price of one plan order (plan, server type, add-ons) per billing period in the customer's billing currency with
 * taxes: the plan order preview (`POST /pricing/preview`) and the plan lines of the cart. The result includes the
 * internal figures (base price, margins); callers strip them for customers.
 */
@Injectable()
export class PlanPricingPreviewService {
  constructor(
    private readonly pricingService: PricingService,
    private readonly taxCalculationService: TaxCalculationService,
    private readonly invoiceTaxContextService: InvoiceTaxContextService,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly serviceTypesRepository: ServiceTypesRepository,
    private readonly planPrices: PlanInfrastructurePriceService,
    private readonly addonService: AddonService,
    private readonly customerCatalogPricing: CustomerCatalogPricingService,
    private readonly addonChildren: AddonChildrenService,
    @Optional() private readonly runtimeGuard?: AddonRuntimeGuardService,
    @Optional() private readonly cloudCredentials?: CustomerCloudCredentialsService,
    @Optional() private readonly startRates?: StartRatesService,
    @Optional() private readonly ordering?: AddonOrderingService,
  ) {}

  async preview(userId: string, dto: PlanPricingPreviewRequest) {
    return await this.previewFor(dto, {
      taxContext: await this.invoiceTaxContextService.resolveForUser(userId),
      // Prices in the ordering customer's billing currency (explicit, else derived from EUR); EUR stays unchanged.
      currency: await this.customerCatalogPricing.currencyForUser(userId),
      userId,
    });
  }

  /** The same preview without a customer: domestic tax of the issuer, prices in the given currency. */
  async previewAnonymous(currency: string, dto: PlanPricingPreviewRequest) {
    return await this.previewFor(dto, {
      taxContext: await this.invoiceTaxContextService.resolveIssuerDefault(),
      currency,
    });
  }

  private async previewFor(
    dto: PlanPricingPreviewRequest,
    context: { taxContext: ResolvedInvoiceTaxContext; currency: string; userId?: string },
  ) {
    const { taxContext, currency, userId } = context;
    const computeOptions = {
      taxTreatment: taxContext.treatment,
      forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
    };
    const standardPlan = await this.servicePlansRepository.findByIdOrThrow(dto.planId);
    // Customer cloud orders (an account chosen, or a plan that requires one) preview the customer cloud price set.
    const priceVariant = previewPriceVariant(standardPlan, dto.requestedConfig, dto.customerCloud === true);
    const plan = planPricingViewFor(standardPlan, priceVariant);
    const taxCategory = resolvePlanTaxCategory(plan);
    const infrastructure = ignoresInfrastructureBase(plan)
      ? null
      : await this.infrastructurePrice(standardPlan, dto.requestedConfig, userId);
    const basePriceOverride = infrastructure?.regular;
    const firstBase = infrastructure?.first ?? null;
    const planPricing = this.pricingService.calculate(plan, basePriceOverride);

    if (plan.serviceTypeId == null && mergeOrderAddonIds(dto.addonIds, plan.providerConfigDefaults).length > 0) {
      throw new BadRequestException('Addons are not supported for plans without a service type');
    }

    // Same server-authoritative expansion as order creation (mandatory plan and child addons always included).
    const expansion =
      plan.serviceTypeId == null
        ? null
        : await this.addonChildren.expandPlanOrderAddons({
            plan,
            requestedAddonIds: dto.addonIds,
            requestedConfig: dto.requestedConfig,
            addonsSupported: await this.addonService.orderProviderSupportsAddons(
              plan.serviceTypeId,
              dto.requestedConfig,
              plan,
            ),
          });
    const { compatible: standardCompatible, incompatible: standardIncompatible } =
      plan.serviceTypeId == null || !expansion
        ? { compatible: [], incompatible: [] }
        : await this.addonService.resolveOrderAddonSelection(
            plan.serviceTypeId,
            expansion.allowedIds,
            expansion.addonIds,
            dto.requestedConfig,
            plan,
          );
    const compatible = standardCompatible.map((addon) => addonPricingViewFor(addon, priceVariant));
    const incompatible = standardIncompatible.map((addon) => addonPricingViewFor(addon, priceVariant));

    // Same runtime guards as the order: required modules must be part of the compatible selection.
    await this.runtimeGuard?.assertSelectionCanActivate({ addons: standardCompatible, phase: 'order', userId });

    if (currency !== DEFAULT_CURRENCY) {
      const inCurrency = await this.previewInCurrency(
        currency,
        plan,
        planPricing,
        basePriceOverride,
        compatible,
        incompatible,
        taxCategory,
        computeOptions,
      );

      return {
        ...inCurrency,
        priceVariant,
        ...(await this.startPrices(
          plan,
          { regular: basePriceOverride, first: firstBase },
          compatible,
          { plan: inCurrency.totalPrice, addons: inCurrency.addonLines },
          currency,
          taxCategory,
          computeOptions,
        )),
      };
    }

    const addonLines = [
      ...compatible.map((addon) => ({
        addonId: addon.id,
        name: addon.name,
        periodPrice: convertAddonPriceToPlanPeriod(addon, plan),
      })),
      ...incompatible.map((addon) => ({
        addonId: addon.id,
        name: addon.name,
        periodPrice: convertAddonPriceToPlanPeriod(addon, plan),
        invalid: true,
      })),
    ];
    const addonsTotal =
      Math.round(compatible.reduce((sum, addon) => sum + convertAddonPriceToPlanPeriod(addon, plan), 0) * 100) / 100;
    const grandTotal = Math.round((planPricing.totalPrice + addonsTotal) * 100) / 100;
    const taxed = enrichPricingWithTax(
      { ...planPricing, totalPrice: grandTotal },
      taxCategory,
      this.taxCalculationService,
      computeOptions,
    );
    const preview = {
      ...taxed,
      basePrice: planPricing.basePrice,
      marginPercent: planPricing.marginPercent,
      marginFixed: planPricing.marginFixed,
      totalPrice: planPricing.totalPrice,
      addonLines,
      addonsTotal,
      grandTotal,
      currency,
      priceVariant,
      ...(await this.startPrices(
        plan,
        { regular: basePriceOverride, first: firstBase },
        compatible,
        { plan: planPricing.totalPrice, addons: addonLines },
        currency,
        taxCategory,
        computeOptions,
      )),
    };

    return preview;
  }

  /** Setup fees, first rate and the price of a short first billing period of an order placed now. */
  private async startPrices(
    plan: ServicePlanEntity,
    eurBase: { regular: number | undefined; first: number | null },
    addons: AddonEntity[],
    regular: { plan: number; addons: Array<{ addonId: string; periodPrice: number | null }> },
    currency: string,
    taxCategory: ReturnType<typeof resolvePlanTaxCategory>,
    computeOptions: ComputeLinesOptions,
  ): Promise<OrderStartPrices & { firstPeriod?: FirstPeriodPrice }> {
    const start = await this.startRates?.orderTotals({
      plan,
      eurBase: eurBase.regular,
      eurFirstBase: eurBase.first,
      addons,
      regular,
      currency,
      allowMissing: true,
    });
    const setupNet = start?.setupNet ?? 0;
    const firstNet = start?.firstNet ?? null;
    const regularNet =
      start?.regularNet ??
      addons.reduce(
        (sum, { id }) => sum + (regular.addons.find((line) => line.addonId === id)?.periodPrice ?? 0),
        regular.plan,
      );
    const totals = (net: number, description: string): StartPriceTotals => {
      const totalNet = roundCurrencyAmount(net, currency);
      const { taxTotal, totalGross } = this.taxCalculationService.computeLines(
        [{ description, quantity: 1, unitPriceNet: totalNet, taxCategory }],
        computeOptions,
      );

      return { totalNet, taxTotal, totalGross };
    };

    return {
      ...(setupNet > 0 ? { setup: totals(setupNet, 'Setup fee') } : {}),
      ...(firstNet !== null
        ? { firstRate: { ...totals(firstNet, 'First period'), endsAt: firstRateEnd(plan, new Date()).toISOString() } }
        : {}),
      ...this.firstPeriodPrice(
        plan,
        firstNet ?? roundCurrencyAmount(regularNet, currency),
        currency,
        taxCategory,
        computeOptions,
      ),
    };
  }

  /** What the first period costs when it is shorter than a full one (ordered now); empty when it costs the full price. */
  private firstPeriodPrice(
    plan: ServicePlanEntity,
    periodNet: number,
    currency: string,
    taxCategory: ReturnType<typeof resolvePlanTaxCategory>,
    computeOptions: ComputeLinesOptions,
  ): { firstPeriod?: FirstPeriodPrice } {
    const period = firstBillingPeriodFrom(plan, new Date());

    if (!period) {
      return {};
    }

    const { days, fullDays } = firstPeriodDays(plan, period.start, period.end);

    if (days >= fullDays) {
      return {};
    }

    const net = roundCurrencyAmount((periodNet * days) / fullDays, currency);
    const totals = this.taxCalculationService.computeLines(
      [{ description: 'First billing period', quantity: 1, unitPriceNet: net, taxCategory }],
      computeOptions,
    );

    return {
      firstPeriod: {
        endsAt: period.end.toISOString(),
        days,
        fullDays,
        totalNet: net,
        taxTotal: totals.taxTotal,
        totalGross: totals.totalGross,
      },
    };
  }

  /** Base price of the previewed selection, as the order would use it; null: the plan's own base price. */
  private async infrastructurePrice(
    plan: ServicePlanEntity,
    requestedConfig: Record<string, unknown> | undefined,
    userId: string | undefined,
  ): Promise<AddonInfrastructurePrice | null> {
    if (!plan.serviceTypeId) {
      return null;
    }

    const serviceType = await this.serviceTypesRepository.findByIdOrThrow(plan.serviceTypeId);
    const ordering = this.ordering?.forProvider(resolveServiceTypeAllowedProviders(serviceType)[0]) ?? null;
    const chosen =
      ordering && plan.allowCustomerProviderSelection === true && !requestedConfig?.['provider']
        ? await ordering.chooseProvider(plan, resolvePlanAllowedProviders(plan, serviceType), requestedConfig ?? {})
        : null;
    const provider = resolveOrderProvider(
      serviceType,
      plan,
      chosen ? { ...requestedConfig, provider: chosen } : requestedConfig,
    );
    const providerDefaults =
      (await this.ownAccountDefaults(plan, provider, requestedConfig, userId)) ??
      normalizeStoredProviderDefaults(serviceType.providerDefaults);

    if (ordering) {
      return provider && plan.autoRecalculatePriceDaily === true
        ? await ordering.price({
            userId,
            plan,
            provider,
            providerDefaults,
            customerCloudAccountId: null,
            config: requestedConfig ?? {},
          })
        : null;
    }

    const requestedServerType =
      plan.allowCustomerServerTypeSelection === true && typeof requestedConfig?.['serverType'] === 'string'
        ? requestedConfig['serverType'].trim()
        : '';
    const selection = {
      plan: { ...plan, serviceType },
      provider,
      region: plan.allowCustomerLocationSelection === true ? readRequestedGeography(requestedConfig) : null,
      serverType: requestedServerType || resolveDefaultServerTypeForProvider(plan.providerConfigDefaults, provider),
      providerDefaults,
    };

    await this.planPrices.assertServerTypeOffered({ ...selection, priced: true });

    const regular = await this.planPrices.monthlyBase(selection);

    return regular === null ? null : { regular, first: null };
  }

  /** Credentials of the chosen cloud account: the platform may have none for its provider. Null: not usable. */
  private async ownAccountDefaults(
    plan: ServicePlanEntity,
    providerId: string | null,
    requestedConfig: Record<string, unknown> | undefined,
    userId: string | undefined,
  ): Promise<Record<string, string> | null> {
    const accountId = requestedConfig?.[CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY];

    if (
      !this.cloudCredentials ||
      !userId ||
      !providerId ||
      typeof accountId !== 'string' ||
      !accountId.trim() ||
      normalizeCustomerCloudAccountMode(plan.customerCloudAccountMode) === CustomerCloudAccountMode.PROHIBITED
    ) {
      return null;
    }

    try {
      return await this.cloudCredentials.providerDefaultsOfOwnAccount({
        userId,
        accountId: accountId.trim(),
        providerId,
      });
    } catch (error) {
      // A cart line may name an account that is gone: the order rejects it, its price stays readable.
      if (error instanceof BadRequestException) {
        return null;
      }

      throw error;
    }
  }

  /**
   * Preview in a non-EUR customer currency: plan price (explicit, else derived; a live server type price is always
   * derived) and addon base prices per currency. Items without a price in the currency are left out of the totals
   * and flagged (`priceUnavailable` on the preview / `unavailable` on addon lines): such an order cannot be placed.
   * Base price and margins stay the internal EUR figures (admins only).
   */
  private async previewInCurrency(
    currency: string,
    plan: ServicePlanEntity,
    planPricing: PricingResult,
    basePriceOverride: number | undefined,
    compatible: AddonEntity[],
    incompatible: AddonEntity[],
    taxCategory: ReturnType<typeof resolvePlanTaxCategory>,
    computeOptions: ComputeLinesOptions,
  ) {
    const planPrice = await this.customerCatalogPricing.planPrice(plan, currency, basePriceOverride);
    const basePrices = await this.customerCatalogPricing.addonBasePrices([...compatible, ...incompatible], currency);
    const periodPrice = (addon: AddonEntity) =>
      this.customerCatalogPricing.addonPeriodPrice(addon, plan, basePrices.get(addon.id), currency);
    const addonLines = [
      ...compatible.map((addon) => {
        const price = periodPrice(addon);

        return {
          addonId: addon.id,
          name: addon.name,
          periodPrice: price,
          ...(price === null ? { unavailable: true } : {}),
        };
      }),
      ...incompatible.map((addon) => ({
        addonId: addon.id,
        name: addon.name,
        periodPrice: periodPrice(addon),
        invalid: true,
      })),
    ];
    const addonsTotal = Math.round(compatible.reduce((sum, addon) => sum + (periodPrice(addon) ?? 0), 0) * 100) / 100;
    const totalPrice = planPrice ?? 0;
    const grandTotal = Math.round((totalPrice + addonsTotal) * 100) / 100;
    const taxed = enrichPricingWithTax(
      { ...planPricing, totalPrice: grandTotal },
      taxCategory,
      this.taxCalculationService,
      computeOptions,
    );
    const unavailable = planPrice === null || compatible.some((addon) => periodPrice(addon) === null);
    const preview = {
      ...taxed,
      basePrice: planPricing.basePrice,
      marginPercent: planPricing.marginPercent,
      marginFixed: planPricing.marginFixed,
      totalPrice,
      addonLines,
      addonsTotal,
      grandTotal,
      currency,
      ...(unavailable ? { priceUnavailable: true } : {}),
    };

    return preview;
  }
}

/** Price set an order preview uses: customer cloud with a chosen account (or a plan that requires one). */
export function previewPriceVariant(
  plan: Pick<ServicePlanEntity, 'customerCloudAccountMode'>,
  requestedConfig: Record<string, unknown> | null | undefined,
  customerCloud = false,
): SubscriptionPriceVariant {
  const mode = normalizeCustomerCloudAccountMode(plan.customerCloudAccountMode);
  const accountId = requestedConfig?.[CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY];
  const chosen = customerCloud || (typeof accountId === 'string' && accountId.trim() !== '');

  return priceVariantOf(
    mode === CustomerCloudAccountMode.REQUIRED || (mode === CustomerCloudAccountMode.OPTIONAL && chosen),
  );
}
