import { RequireScopes } from '@forepath/identity/backend';
import { DEFAULT_CURRENCY } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Body, Controller, Post, Req } from '@nestjs/common';

import { PricingPreviewDto } from '../dto/pricing-preview.dto';
import { TaxPreviewRequestDto } from '../dto/tax-preview.dto';
import type { AddonEntity } from '../entities/addon.entity';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import { AddonsRepository } from '../repositories/addons.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { ServiceTypesRepository } from '../repositories/service-types.repository';
import { AddonService } from '../services/addon.service';
import { CustomerCatalogPricingService } from '../services/customer-catalog-pricing.service';
import { InvoiceTaxContextService } from '../services/invoice-tax-context.service';
import { PricingService, type PricingResult } from '../services/pricing.service';
import { ProviderServerTypesService } from '../services/provider-server-types.service';
import { TaxCalculationService, type ComputeLinesOptions } from '../services/tax-calculation.service';
import { TaxPreviewService } from '../services/tax-preview.service';
import { convertAddonPriceToPlanPeriod } from '../utils/addon-pricing.util';
import { getUserFromRequest, type RequestWithUser } from '../utils/billing-access.utils';
import { canViewInternalPricing, withoutInternalPricing } from '../utils/internal-pricing-visibility.util';
import { mergeOrderAddonIds, parsePlanAllowedAddonIds } from '../utils/plan-addons.utils';
import { resolvePlanTaxCategory } from '../utils/plan-tax.utils';
import { enrichPricingWithTax } from '../utils/pricing-tax.utils';
import { normalizeStoredProviderDefaults } from '../utils/provider-env-defaults.utils';
import { resolveEffectiveProvider } from '../utils/provider-selection.utils';
import { resolveDefaultServerTypeForProvider } from '../utils/provider-server-type.utils';
import { resolveServerTypePriceMonthly } from '../utils/server-type-billing.utils';

@Controller('pricing')
@RequireScopes('catalog:read')
export class PricingController {
  constructor(
    private readonly pricingService: PricingService,
    private readonly taxCalculationService: TaxCalculationService,
    private readonly invoiceTaxContextService: InvoiceTaxContextService,
    private readonly taxPreviewService: TaxPreviewService,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly serviceTypesRepository: ServiceTypesRepository,
    private readonly providerServerTypesService: ProviderServerTypesService,
    private readonly addonService: AddonService,
    private readonly addonsRepository: AddonsRepository,
    private readonly customerCatalogPricing: CustomerCatalogPricingService,
  ) {}

  @Post('preview')
  async preview(@Body() dto: PricingPreviewDto, @Req() req?: RequestWithUser) {
    if (!dto.planId) {
      const empty = {
        totalPrice: 0,
        basePrice: 0,
        marginPercent: 0,
        marginFixed: 0,
        taxTotal: 0,
        totalGross: 0,
        taxRate: 0,
        taxCategory: 'standard',
        addonLines: [],
        addonsTotal: 0,
        grandTotal: 0,
        currency: await this.customerCatalogPricing.currencyForRequest(req),
      };

      return canViewInternalPricing(req) ? empty : withoutInternalPricing(empty);
    }

    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    const taxContext = await this.invoiceTaxContextService.resolveForUser(userInfo.userId);
    const computeOptions = {
      taxTreatment: taxContext.treatment,
      forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
    };
    const plan = await this.servicePlansRepository.findByIdOrThrow(dto.planId);
    const taxCategory = resolvePlanTaxCategory(plan);
    const allowCustomerServerTypeSelection = plan.allowCustomerServerTypeSelection === true;
    // Live catalog prices apply only when customers can pick a server type. Fixed-price plans may
    // still store a provisioning serverType in providerConfigDefaults — that must not override basePrice.
    let serverTypeId = '';

    if (allowCustomerServerTypeSelection) {
      const requestedServerType = dto.requestedConfig?.['serverType'];
      const serviceType = plan.serviceTypeId
        ? await this.serviceTypesRepository.findByIdOrThrow(plan.serviceTypeId)
        : null;
      const provider = serviceType ? resolveEffectiveProvider(serviceType, plan, dto.requestedConfig) : null;

      serverTypeId =
        typeof requestedServerType === 'string' && requestedServerType.trim()
          ? requestedServerType.trim()
          : (resolveDefaultServerTypeForProvider(plan.providerConfigDefaults, provider) ?? '');
    }

    let planPricing = this.pricingService.calculate(plan);
    let basePriceOverride: number | undefined;

    if (serverTypeId && plan.serviceTypeId) {
      const serviceType = await this.serviceTypesRepository.findByIdOrThrow(plan.serviceTypeId);
      const provider = resolveEffectiveProvider(serviceType, plan, dto.requestedConfig);
      const providerDefaults = normalizeStoredProviderDefaults(serviceType.providerDefaults);
      const priceMonthly = await resolveServerTypePriceMonthly(
        this.providerServerTypesService,
        provider,
        serverTypeId,
        providerDefaults,
      );

      if (priceMonthly != null) {
        planPricing = this.pricingService.calculate(plan, priceMonthly);
        basePriceOverride = priceMonthly;
      }
    }

    const selectedAddonIds = mergeOrderAddonIds(dto.addonIds, plan.providerConfigDefaults);

    if (plan.serviceTypeId == null && selectedAddonIds.length > 0) {
      throw new BadRequestException('Addons are not supported for plans without a service type');
    }

    const { compatible, incompatible } =
      plan.serviceTypeId == null
        ? { compatible: [], incompatible: [] }
        : await this.addonService.resolveOrderAddonSelection(
            plan.serviceTypeId,
            parsePlanAllowedAddonIds(plan.providerConfigDefaults),
            selectedAddonIds,
            dto.requestedConfig,
            plan,
          );
    // Prices in the ordering customer's billing currency (explicit, else derived from EUR); EUR stays unchanged.
    const currency = await this.customerCatalogPricing.currencyForUser(userInfo.userId);

    if (currency !== DEFAULT_CURRENCY) {
      return await this.previewInCurrency(
        req,
        currency,
        plan,
        planPricing,
        basePriceOverride,
        compatible,
        incompatible,
        taxCategory,
        computeOptions,
      );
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
    };

    // Base price and margins are internal: customers see the final prices only.
    return canViewInternalPricing(req) ? preview : withoutInternalPricing(preview);
  }

  /**
   * Preview in a non-EUR customer currency: plan price (explicit, else derived; a live server type price is always
   * derived) and addon base prices per currency. Items without a price in the currency are left out of the totals
   * and flagged (`priceUnavailable` on the preview / `unavailable` on addon lines): such an order cannot be placed.
   * Base price and margins stay the internal EUR figures (admins only).
   */
  private async previewInCurrency(
    req: RequestWithUser | undefined,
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

    return canViewInternalPricing(req) ? preview : withoutInternalPricing(preview);
  }

  @Post('tax-preview')
  async taxPreview(@Body() dto: TaxPreviewRequestDto, @Req() req?: RequestWithUser) {
    const userInfo = getUserFromRequest(req || ({} as RequestWithUser));

    if (!userInfo.userId) {
      throw new BadRequestException('User not authenticated');
    }

    return await this.taxPreviewService.preview({
      userId: userInfo.userId,
      lineItems: dto.lineItems,
    });
  }
}
