import {
  CATALOG_PRICES,
  catalogPriceDecimals,
  type CatalogPricesApi,
  CatalogPriceTargetType,
  CURRENCY_PRICING,
  type CurrencyPricingApi,
  roundToDecimals,
} from '@decabill/tax-currency-api';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Inject, BadRequestException, Injectable } from '@nestjs/common';

import type { ServicePlanEntity } from '../entities/service-plan.entity';

import { PricingService } from './pricing.service';

export interface PlanPriceInput {
  baseCurrency?: string | null;
  basePrice?: string | null;
  marginFixed?: string | null;
  allowCustomerServerTypeSelection?: boolean | null;
  autoRecalculatePriceDaily?: boolean | null;
}

export interface PlanPriceColumns {
  baseCurrency: string;
  /** Canonical EUR columns. */
  basePrice: string | undefined;
  marginFixed: string | undefined;
  baseCurrencyBasePrice: string | null;
  baseCurrencyMarginFixed: string | null;
}

/**
 * Base currency of service plans: the admin enters the base price and fixed margin in the plan's base currency; the
 * canonical EUR columns (used by every EUR consumer: invoices, proration, offers, derivation into other currencies)
 * are converted at the ECB rate of the day the plan is saved, and the customer price in the base currency is kept as
 * a managed explicit catalog price so customers billing in it pay exactly what was entered.
 */
@Injectable()
export class PlanBaseCurrencyService {
  constructor(
    @Inject(CURRENCY_PRICING) private readonly currencyPricing: CurrencyPricingApi,
    @Inject(CATALOG_PRICES) private readonly catalogPrices: CatalogPricesApi,
    private readonly pricing: PricingService,
  ) {}

  /** Columns to store for the entered prices (EUR: unchanged, base columns cleared). */
  async resolve(input: PlanPriceInput): Promise<PlanPriceColumns> {
    const baseCurrency = normalizeCurrency(input.baseCurrency);

    if (baseCurrency === DEFAULT_CURRENCY) {
      return {
        baseCurrency,
        basePrice: input.basePrice ?? undefined,
        marginFixed: input.marginFixed ?? undefined,
        baseCurrencyBasePrice: null,
        baseCurrencyMarginFixed: null,
      };
    }

    if (input.allowCustomerServerTypeSelection === true || input.autoRecalculatePriceDaily === true) {
      throw new BadRequestException('Plans priced by the provider stay in EUR');
    }

    if (input.basePrice === null || input.basePrice === undefined || input.basePrice === '') {
      throw new BadRequestException(`A base price in ${baseCurrency} is required`);
    }

    const toEur = async (amount: string | null | undefined): Promise<string | undefined> =>
      amount === null || amount === undefined || amount === ''
        ? undefined
        : (
            await this.currencyPricing.convert(
              Number(amount),
              baseCurrency,
              DEFAULT_CURRENCY,
              CatalogPriceTargetType.SERVICE_PLAN,
            )
          ).amount.toFixed(4);

    return {
      baseCurrency,
      basePrice: await toEur(input.basePrice),
      marginFixed: await toEur(input.marginFixed),
      baseCurrencyBasePrice: input.basePrice,
      baseCurrencyMarginFixed: input.marginFixed ?? null,
    };
  }

  /** Addon variant of {@link resolve}: only the base price is priced (no margins). */
  async resolveAddon(input: {
    baseCurrency?: string | null;
    basePrice?: string | null;
  }): Promise<{ baseCurrency: string; basePrice: string | null | undefined; baseCurrencyBasePrice: string | null }> {
    const baseCurrency = normalizeCurrency(input.baseCurrency);

    if (baseCurrency === DEFAULT_CURRENCY) {
      return { baseCurrency, basePrice: input.basePrice, baseCurrencyBasePrice: null };
    }

    if (input.basePrice === null || input.basePrice === undefined || input.basePrice === '') {
      throw new BadRequestException(`A base price in ${baseCurrency} is required`);
    }

    const eur = await this.currencyPricing.convert(
      Number(input.basePrice),
      baseCurrency,
      DEFAULT_CURRENCY,
      CatalogPriceTargetType.ADDON,
    );

    return { baseCurrency, basePrice: eur.amount.toFixed(4), baseCurrencyBasePrice: input.basePrice };
  }

  /** Managed explicit price of a non-EUR addon base currency (the entered base price). */
  async syncAddonManagedPrice(addon: {
    id: string;
    baseCurrency?: string | null;
    baseCurrencyBasePrice?: string | null;
  }): Promise<void> {
    const baseCurrency = normalizeCurrency(addon.baseCurrency);

    if (baseCurrency === DEFAULT_CURRENCY || addon.baseCurrencyBasePrice == null) {
      return;
    }

    await this.catalogPrices.set(
      CatalogPriceTargetType.ADDON,
      addon.id,
      baseCurrency,
      roundToDecimals(
        Number(addon.baseCurrencyBasePrice),
        catalogPriceDecimals(CatalogPriceTargetType.ADDON, baseCurrency),
      ),
    );
  }

  /**
   * Keeps the managed explicit price of a non-EUR base currency in line with the entered amounts (customer price per
   * period = base price + percent margin + fixed margin, all in the base currency).
   */
  async syncManagedPrice(plan: ServicePlanEntity): Promise<void> {
    const baseCurrency = normalizeCurrency(plan.baseCurrency);

    if (baseCurrency === DEFAULT_CURRENCY) {
      return;
    }

    const total = this.pricing.calculate({
      ...plan,
      basePrice: plan.baseCurrencyBasePrice ?? undefined,
      marginFixed: plan.baseCurrencyMarginFixed ?? undefined,
    } as ServicePlanEntity).totalPrice;

    await this.catalogPrices.set(
      CatalogPriceTargetType.SERVICE_PLAN,
      plan.id,
      baseCurrency,
      roundToDecimals(total, catalogPriceDecimals(CatalogPriceTargetType.SERVICE_PLAN, baseCurrency)),
    );
  }
}
