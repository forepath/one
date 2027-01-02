import {
  CATALOG_PRICE_VIEWS,
  CATALOG_PRICES,
  catalogPriceDecimals,
  type CatalogPricesApi,
  CatalogPriceTargetType,
  type CatalogPriceViewsApi,
  CURRENCY_PRICING,
  type CurrencyPricingApi,
  roundToDecimals,
} from '@decabill/tax-currency-api';
import {
  CustomerCloudAccountMode,
  CustomerCloudPricingMode,
  normalizeCustomerCloudAccountMode,
  normalizeCustomerCloudPricingMode,
} from '@forepath/decabill/backend/util-contributor-host';
import { type CatalogPriceInputDto } from '@forepath/shared/backend/util-currency-input';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Inject, BadRequestException, Injectable } from '@nestjs/common';

import { CustomerCloudAccountsService } from '../../cloud-accounts/services/customer-cloud-accounts.service';
import type { AddonEntity } from '../../entities/addon.entity';
import type { ServicePlanEntity } from '../../entities/service-plan.entity';
import { PricingService } from '../../services/pricing.service';
import { customerCloudAddonPricingView, customerCloudPlanPricingView } from '../utils/customer-cloud-pricing.utils';

/** Customer cloud fields of plan create / update requests. */
export interface CustomerCloudPlanInput {
  customerCloudAccountMode?: CustomerCloudAccountMode;
  customerDnsAccountMode?: CustomerCloudAccountMode;
  customerCloudPricingMode?: CustomerCloudPricingMode;
  customerCloudBasePrice?: string | null;
  customerCloudMarginPercent?: string | null;
  customerCloudMarginFixed?: string | null;
  customerCloudPrices?: CatalogPriceInputDto[];
}

/** Customer cloud fields of addon create / update requests. */
export interface CustomerCloudAddonInput {
  customerCloudPricingMode?: CustomerCloudPricingMode;
  customerCloudBasePrice?: string | null;
  customerCloudPrices?: CatalogPriceInputDto[];
}

type PlanColumns = Pick<
  ServicePlanEntity,
  | 'customerCloudAccountMode'
  | 'customerDnsAccountMode'
  | 'customerCloudPricingMode'
  | 'customerCloudBasePrice'
  | 'customerCloudMarginPercent'
  | 'customerCloudMarginFixed'
  | 'customerCloudBaseCurrencyBasePrice'
  | 'customerCloudBaseCurrencyMarginFixed'
>;

/**
 * Plan and addon settings of customer cloud accounts: the account mode of plans (prohibited / optional / required,
 * only with a provider that supports customer cloud accounts) and the customer cloud price set (standard, or custom
 * amounts entered in the item's base currency like the standard prices: canonical EUR columns derived at the ECB rate
 * on save, the entered price kept as managed explicit price, explicit prices in other currencies on the
 * `*_customer_cloud` catalog targets).
 */
@Injectable()
export class CustomerCloudCatalogSettingsService {
  constructor(
    private readonly accounts: CustomerCloudAccountsService,
    @Inject(CURRENCY_PRICING) private readonly currencyPricing: CurrencyPricingApi,
    @Inject(CATALOG_PRICES) private readonly catalogPrices: CatalogPricesApi,
    @Inject(CATALOG_PRICE_VIEWS) private readonly catalogPriceViews: CatalogPriceViewsApi,
    private readonly pricing: PricingService,
  ) {}

  /**
   * Plan columns for the request (only changed / defaulted ones on update). Rewrites the dto's customer cloud amounts
   * to EUR (like the standard prices), so price change detection compares EUR with EUR.
   */
  async resolvePlanColumns(params: {
    dto: CustomerCloudPlanInput;
    existing?: ServicePlanEntity | null;
    /** Plan without a service type (billing only). */
    isNone: boolean;
    /** Providers the plan offers (resolved allowlist). */
    planProviders: string[];
    baseCurrency: string;
  }): Promise<Partial<PlanColumns>> {
    const { dto, existing, isNone, planProviders } = params;
    const baseCurrency = normalizeCurrency(params.baseCurrency);
    const mode = normalizeCustomerCloudAccountMode(dto.customerCloudAccountMode ?? existing?.customerCloudAccountMode);
    const pricingMode = normalizeCustomerCloudPricingMode(
      dto.customerCloudPricingMode ?? existing?.customerCloudPricingMode,
    );

    if (mode !== CustomerCloudAccountMode.PROHIBITED) {
      if (isNone) {
        throw new BadRequestException('Customer cloud accounts need a plan with a service type');
      }

      if (!planProviders.some((providerId) => this.accounts.providerSupported(providerId))) {
        throw new BadRequestException('None of the plan providers supports customer cloud accounts');
      }
    }

    const dnsMode = normalizeCustomerCloudAccountMode(dto.customerDnsAccountMode ?? existing?.customerDnsAccountMode);

    if (isNone && dnsMode !== CustomerCloudAccountMode.PROHIBITED) {
      throw new BadRequestException('Own DNS accounts need a plan with a service type');
    }

    this.catalogPriceViews.validateInput(
      CatalogPriceTargetType.SERVICE_PLAN_CUSTOMER_CLOUD,
      dto.customerCloudPrices,
      baseCurrency,
    );

    const columns: Partial<PlanColumns> = {};

    if (dto.customerCloudAccountMode !== undefined || !existing) {
      columns.customerCloudAccountMode = mode;
    }

    if (dto.customerDnsAccountMode !== undefined || !existing) {
      columns.customerDnsAccountMode = dnsMode;
    }

    if (dto.customerCloudPricingMode !== undefined || !existing) {
      columns.customerCloudPricingMode = pricingMode;
    }

    const amountsTouched =
      dto.customerCloudBasePrice !== undefined ||
      dto.customerCloudMarginPercent !== undefined ||
      dto.customerCloudMarginFixed !== undefined ||
      dto.customerCloudPricingMode !== undefined ||
      (existing != null && normalizeCurrency(existing.baseCurrency) !== baseCurrency);

    if (!amountsTouched && existing) {
      return columns;
    }

    const keepsBase = existing != null && normalizeCurrency(existing.baseCurrency) === baseCurrency;
    const enteredBase =
      dto.customerCloudBasePrice !== undefined
        ? dto.customerCloudBasePrice
        : keepsBase && baseCurrency !== DEFAULT_CURRENCY
          ? (existing?.customerCloudBaseCurrencyBasePrice ?? null)
          : (existing?.customerCloudBasePrice ?? null);
    const enteredFixed =
      dto.customerCloudMarginFixed !== undefined
        ? dto.customerCloudMarginFixed
        : keepsBase && baseCurrency !== DEFAULT_CURRENCY
          ? (existing?.customerCloudBaseCurrencyMarginFixed ?? null)
          : (existing?.customerCloudMarginFixed ?? null);
    const marginPercent =
      dto.customerCloudMarginPercent !== undefined
        ? dto.customerCloudMarginPercent
        : (existing?.customerCloudMarginPercent ?? null);

    if (pricingMode === CustomerCloudPricingMode.CUSTOM && !hasAmount(enteredBase)) {
      throw new BadRequestException('Custom customer cloud pricing needs a base price');
    }

    const eurBase = await this.toEur(enteredBase, baseCurrency, CatalogPriceTargetType.SERVICE_PLAN);
    const eurFixed = await this.toEur(enteredFixed, baseCurrency, CatalogPriceTargetType.SERVICE_PLAN);

    columns.customerCloudBasePrice = eurBase;
    columns.customerCloudMarginPercent = hasAmount(marginPercent) ? marginPercent : null;
    columns.customerCloudMarginFixed = eurFixed;
    columns.customerCloudBaseCurrencyBasePrice = baseCurrency === DEFAULT_CURRENCY ? null : (enteredBase ?? null);
    columns.customerCloudBaseCurrencyMarginFixed = baseCurrency === DEFAULT_CURRENCY ? null : (enteredFixed ?? null);

    dto.customerCloudBasePrice = eurBase;
    dto.customerCloudMarginFixed = eurFixed;
    dto.customerCloudMarginPercent = columns.customerCloudMarginPercent;

    return columns;
  }

  /** After the plan was saved: explicit customer cloud prices and the managed price of a non-EUR base currency. */
  async syncPlanPrices(plan: ServicePlanEntity, prices: CatalogPriceInputDto[] | undefined): Promise<void> {
    const target = CatalogPriceTargetType.SERVICE_PLAN_CUSTOMER_CLOUD;

    if (normalizeCustomerCloudPricingMode(plan.customerCloudPricingMode) !== CustomerCloudPricingMode.CUSTOM) {
      // Standard prices apply: the customer cloud price set has no prices of its own.
      await this.catalogPrices.deleteForTarget(target, plan.id);

      return;
    }

    await this.catalogPriceViews.save(target, plan.id, prices, plan.baseCurrency);

    const baseCurrency = normalizeCurrency(plan.baseCurrency);

    if (baseCurrency === DEFAULT_CURRENCY || plan.customerCloudBaseCurrencyBasePrice == null) {
      return;
    }

    const total = this.pricing.calculate({
      ...customerCloudPlanPricingView(plan),
      basePrice: plan.customerCloudBaseCurrencyBasePrice ?? undefined,
      marginFixed: plan.customerCloudBaseCurrencyMarginFixed ?? undefined,
    } as ServicePlanEntity).totalPrice;

    await this.catalogPrices.set(
      target,
      plan.id,
      baseCurrency,
      roundToDecimals(total, catalogPriceDecimals(target, baseCurrency)),
    );
  }

  /** Addon columns of the customer cloud price set (amounts in the addon's base currency, EUR derived). */
  async resolveAddonColumns(params: {
    dto: CustomerCloudAddonInput;
    existing?: AddonEntity | null;
    baseCurrency: string;
  }): Promise<
    Partial<
      Pick<AddonEntity, 'customerCloudPricingMode' | 'customerCloudBasePrice' | 'customerCloudBaseCurrencyBasePrice'>
    >
  > {
    const { dto, existing } = params;
    const baseCurrency = normalizeCurrency(params.baseCurrency);
    const pricingMode = normalizeCustomerCloudPricingMode(
      dto.customerCloudPricingMode ?? existing?.customerCloudPricingMode,
    );

    this.catalogPriceViews.validateInput(
      CatalogPriceTargetType.ADDON_CUSTOMER_CLOUD,
      dto.customerCloudPrices,
      baseCurrency,
    );

    const touched =
      dto.customerCloudPricingMode !== undefined ||
      dto.customerCloudBasePrice !== undefined ||
      !existing ||
      normalizeCurrency(existing.baseCurrency) !== baseCurrency;

    if (!touched) {
      return {};
    }

    const keepsBase = existing != null && normalizeCurrency(existing.baseCurrency) === baseCurrency;
    const entered =
      dto.customerCloudBasePrice !== undefined
        ? dto.customerCloudBasePrice
        : keepsBase && baseCurrency !== DEFAULT_CURRENCY
          ? (existing?.customerCloudBaseCurrencyBasePrice ?? null)
          : (existing?.customerCloudBasePrice ?? null);

    if (pricingMode === CustomerCloudPricingMode.CUSTOM && !hasAmount(entered)) {
      throw new BadRequestException('Custom customer cloud pricing needs a base price');
    }

    return {
      customerCloudPricingMode: pricingMode,
      customerCloudBasePrice: await this.toEur(entered, baseCurrency, CatalogPriceTargetType.ADDON),
      customerCloudBaseCurrencyBasePrice: baseCurrency === DEFAULT_CURRENCY ? null : (entered ?? null),
    };
  }

  async syncAddonPrices(addon: AddonEntity, prices: CatalogPriceInputDto[] | undefined): Promise<void> {
    const target = CatalogPriceTargetType.ADDON_CUSTOMER_CLOUD;

    if (normalizeCustomerCloudPricingMode(addon.customerCloudPricingMode) !== CustomerCloudPricingMode.CUSTOM) {
      await this.catalogPrices.deleteForTarget(target, addon.id);

      return;
    }

    await this.catalogPriceViews.save(target, addon.id, prices, addon.baseCurrency);

    const baseCurrency = normalizeCurrency(addon.baseCurrency);

    if (baseCurrency !== DEFAULT_CURRENCY && addon.customerCloudBaseCurrencyBasePrice != null) {
      await this.catalogPrices.set(
        target,
        addon.id,
        baseCurrency,
        roundToDecimals(Number(addon.customerCloudBaseCurrencyBasePrice), catalogPriceDecimals(target, baseCurrency)),
      );
    }
  }

  /** Explicit customer cloud prices of a plan (admin responses). */
  async planPrices(planId: string): Promise<Array<{ currency: string; amount: number }>> {
    return (
      await this.catalogPriceViews.forTarget(CatalogPriceTargetType.SERVICE_PLAN_CUSTOMER_CLOUD, planId, null, [])
    ).prices;
  }

  async addonPrices(addonId: string): Promise<Array<{ currency: string; amount: number }>> {
    return (await this.catalogPriceViews.forTarget(CatalogPriceTargetType.ADDON_CUSTOMER_CLOUD, addonId, null, []))
      .prices;
  }

  /** EUR customer price per period of the plan's customer cloud price set. */
  planCustomerCloudPrice(plan: ServicePlanEntity): number {
    return this.pricing.calculate(customerCloudPlanPricingView(plan)).totalPrice;
  }

  addonCustomerCloudBasePrice(addon: AddonEntity): string | null {
    return customerCloudAddonPricingView(addon).basePrice ?? null;
  }

  private async toEur(
    amount: string | null | undefined,
    baseCurrency: string,
    targetType: CatalogPriceTargetType,
  ): Promise<string | null> {
    if (!hasAmount(amount)) {
      return null;
    }

    if (baseCurrency === DEFAULT_CURRENCY) {
      return String(amount);
    }

    return (
      await this.currencyPricing.convert(Number(amount), baseCurrency, DEFAULT_CURRENCY, targetType)
    ).amount.toFixed(4);
  }
}

function hasAmount(value: string | null | undefined): value is string {
  return value !== null && value !== undefined && String(value).trim() !== '';
}
