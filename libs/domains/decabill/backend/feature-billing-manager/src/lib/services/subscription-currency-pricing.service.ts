import {
  catalogPriceDecimals,
  CatalogPriceTargetType,
  CURRENCY_PRICING,
  type CurrencyPricingApi,
  roundToDecimals,
} from '@decabill/tax-currency-api';
import { type ExchangeRatesApi, EXCHANGE_RATES } from '@decabill/tax-currency-api';
import { toBookingDate } from '@forepath/decabill/backend/util-booking-date';
import { CurrencyPriceUnavailableException } from '@forepath/decabill/backend/util-contributor-host';
import { DEFAULT_CURRENCY, currencyMinorUnits, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Injectable, Inject } from '@nestjs/common';
import { type EntityManager } from 'typeorm';

import { BILLING_BASE_PRICE_CONFIG_KEY } from '../catalog/constants/period-price.constants';
import {
  addonCatalogTarget,
  ignoresInfrastructureBase,
  planCatalogTarget,
} from '../catalog/utils/customer-cloud-pricing.utils';
import {
  resolveSubscriptionBillingBaseOverride,
  type SubscriptionItemBillingContext,
} from '../catalog/utils/period-price.utils';
import type { AddonEntity } from '../entities/addon.entity';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import { convertAddonPriceToPlanPeriod } from '../utils/addon-pricing.util';
import {
  type SubscriptionCurrencyPricingSnapshot,
  withSubscriptionCurrencyPricing,
} from '../utils/subscription-currency-pricing.util';

import { PricingService } from './pricing.service';
import { ProviderServerTypesService } from './provider-server-types.service';

/** Two EUR infrastructure base prices are the same (stored with 4 decimals). */
function sameBase(left: number, right: number): boolean {
  return Math.abs(left - right) < 0.00005;
}

/**
 * Prices subscriptions in their own currency (`billing_subscriptions.currency`, the customer's billing currency at
 * order time). EUR subscriptions are priced exactly as before (`PricingService`, addon EUR prices) without any rate
 * or catalog lookup.
 *
 * Other currencies freeze their pricing basis in a snapshot on the subscription item
 * (`BILLING_CURRENCY_PRICING_CONFIG_KEY`, see `SubscriptionCurrencyPricingSnapshot`): the plan's explicit price in the
 * currency, or the ECB rate the EUR price is converted at. The billed price therefore only changes through the
 * price-change flows (daily recalculation, plan price migration, configuration changes), never with daily FX noise.
 */
@Injectable()
export class SubscriptionCurrencyPricingService {
  constructor(
    @Inject(CURRENCY_PRICING) private readonly currencyPricing: CurrencyPricingApi,
    private readonly pricingService: PricingService,
    @Inject(EXCHANGE_RATES) private readonly fx: ExchangeRatesApi<EntityManager>,
    private readonly providerServerTypesService: ProviderServerTypesService,
  ) {}

  /**
   * Item config snapshot of a new subscription in `currency` with its pricing frozen: the snapshot
   * (`BILLING_CURRENCY_PRICING_CONFIG_KEY`) and the EUR infrastructure base (`billingBasePrice`, so later bills use
   * the base of the order). EUR: the config unchanged.
   *
   * @param params.fixedPeriodNet negotiated period price incl. addons (offer line); the addons' own prices (in the
   *   currency) are taken off to get the plan part.
   * @throws CurrencyPriceUnavailableException (400) when the price needs an exchange rate and none exists.
   */
  async prepareOrderConfig(params: {
    plan: ServicePlanEntity;
    currency: string | null | undefined;
    configSnapshot: Record<string, unknown>;
    serviceType?: SubscriptionItemBillingContext['serviceType'];
    addons?: Array<
      Pick<AddonEntity, 'id' | 'basePrice' | 'priceIntervalType' | 'priceIntervalValue' | 'pricingVariant'>
    >;
    fixedPeriodNet?: number | null;
  }): Promise<{ configSnapshot: Record<string, unknown>; snapshot: SubscriptionCurrencyPricingSnapshot | null }> {
    const code = normalizeCurrency(params.currency);

    if (code === DEFAULT_CURRENCY) {
      return { configSnapshot: params.configSnapshot, snapshot: null };
    }

    const eurBase = await resolveSubscriptionBillingBaseOverride(
      [
        {
          configSnapshot: params.configSnapshot,
          serviceType: params.serviceType ?? params.plan.serviceType ?? undefined,
        },
      ],
      params.plan,
      this.providerServerTypesService,
    );
    let fixedPlanAmount: number | undefined;

    if (params.fixedPeriodNet != null && Number.isFinite(params.fixedPeriodNet)) {
      let addonsTotal = 0;

      for (const addon of params.addons ?? []) {
        addonsTotal += await this.addonPeriodPrice(addon, params.plan, code);
      }

      fixedPlanAmount = Math.max(0, params.fixedPeriodNet - addonsTotal);
    }

    const snapshot = await this.buildSnapshot(params.plan, code, { eurBase, fixedPlanAmount });
    const withBase =
      eurBase != null && params.configSnapshot[BILLING_BASE_PRICE_CONFIG_KEY] == null
        ? { ...params.configSnapshot, [BILLING_BASE_PRICE_CONFIG_KEY]: eurBase }
        : params.configSnapshot;

    return { configSnapshot: withSubscriptionCurrencyPricing(withBase, snapshot), snapshot };
  }

  /**
   * Price per billing period (net, plan + addons) of an order in `currency`, as a new subscription would bill it
   * (offer lines, order previews). EUR: plan price (base + margins, server type) + EUR addon prices.
   *
   * @throws CurrencyPriceUnavailableException (400) when a rate is needed and none exists.
   */
  async orderPeriodNet(params: {
    plan: ServicePlanEntity;
    currency: string | null | undefined;
    configSnapshot: Record<string, unknown>;
    serviceType?: SubscriptionItemBillingContext['serviceType'];
    addons?: Array<
      Pick<AddonEntity, 'id' | 'basePrice' | 'priceIntervalType' | 'priceIntervalValue' | 'pricingVariant'>
    >;
  }): Promise<number> {
    const code = normalizeCurrency(params.currency);
    const eurBase = await resolveSubscriptionBillingBaseOverride(
      [
        {
          configSnapshot: params.configSnapshot,
          serviceType: params.serviceType ?? params.plan.serviceType ?? undefined,
        },
      ],
      params.plan,
      this.providerServerTypesService,
    );
    let total = await this.planPeriodNet({ currency: code, plan: params.plan, eurBase });

    for (const addon of params.addons ?? []) {
      total += await this.addonPeriodPrice(addon, params.plan, code);
    }

    return roundToDecimals(total, catalogPriceDecimals(CatalogPriceTargetType.SERVICE_PLAN, code));
  }

  /**
   * Pricing snapshot for a new subscription (or a refreshed one) in `currency`; null for EUR.
   *
   * @param options.eurBase EUR infrastructure base of the subscription (server type), default: the plan base price.
   * @param options.fixedPlanAmount negotiated plan price per period (net, in `currency`), e.g. from an offer line.
   * @throws CurrencyPriceUnavailableException (400) when a rate is needed and none exists.
   */
  async buildSnapshot(
    plan: ServicePlanEntity,
    currency: string | null | undefined,
    options: { eurBase?: number | null; fixedPlanAmount?: number | null; date?: Date | string } = {},
  ): Promise<SubscriptionCurrencyPricingSnapshot | null> {
    const code = normalizeCurrency(currency);

    if (code === DEFAULT_CURRENCY) {
      return null;
    }

    const planBase = this.pricingService.calculate(plan).basePrice;
    // Like the customer price lists / order preview: the plan's explicit price applies to the plan without a server
    // type price of its own; a server type price (infrastructure base) is always derived from the EUR total.
    // Customer cloud prices never carry the infrastructure base: their explicit price always applies.
    const hasInfraBase = options.eurBase != null && !ignoresInfrastructureBase(plan);
    const eurBase = options.eurBase ?? planBase;

    if (options.fixedPlanAmount != null && Number.isFinite(options.fixedPlanAmount)) {
      const rate = await this.findRate(code, options.date);

      return {
        currency: code,
        source: 'fixed',
        rate: rate?.rate ?? null,
        rateDate: rate?.rateDate ?? null,
        amount: this.round(Math.max(0, options.fixedPlanAmount), code),
        eurBase,
      };
    }

    const price = await this.currencyPricing.price(
      planCatalogTarget(plan),
      hasInfraBase ? null : plan.id,
      this.pricingService.calculate(plan, hasInfraBase ? eurBase : undefined).totalPrice,
      code,
      { date: options.date },
    );

    if (price.source === 'explicit') {
      // Frozen as well, for later server type differences (none needed while the plan has no server type).
      const rate = await this.findRate(code, options.date);

      return {
        currency: code,
        source: 'explicit',
        rate: rate?.rate ?? null,
        rateDate: rate?.rateDate ?? null,
        amount: price.amount,
      };
    }

    return {
      currency: code,
      source: 'derived',
      rate: price.rate ?? null,
      rateDate: price.rateDate ?? null,
    };
  }

  /**
   * Plan price per billing period (net) in the subscription currency, without addons.
   *
   * EUR: `PricingService.calculate(plan, eurBase).totalPrice` (unchanged). Other currencies use `snapshot`; a
   * subscription without one (e.g. created before its currency was known) is priced like a new order today.
   *
   * @throws CurrencyPriceUnavailableException (400) when a rate is needed and none exists.
   */
  async planPeriodNet(params: {
    currency: string | null | undefined;
    plan: ServicePlanEntity;
    /** EUR infrastructure base of the subscription (`resolveSubscriptionBillingBaseOverride`). */
    eurBase?: number;
    snapshot?: SubscriptionCurrencyPricingSnapshot | null;
    date?: Date | string;
  }): Promise<number> {
    const code = normalizeCurrency(params.currency);

    if (code === DEFAULT_CURRENCY) {
      return this.pricingService.calculate(params.plan, params.eurBase).totalPrice;
    }

    const snapshot =
      params.snapshot && params.snapshot.currency === code
        ? params.snapshot
        : await this.buildSnapshot(params.plan, code, { eurBase: params.eurBase, date: params.date });

    return await this.applySnapshot(params.plan, params.eurBase, snapshot as SubscriptionCurrencyPricingSnapshot);
  }

  /** Plan price per period from a snapshot (see `SubscriptionCurrencyPricingSource`). */
  async applySnapshot(
    plan: ServicePlanEntity,
    eurBase: number | undefined,
    snapshot: SubscriptionCurrencyPricingSnapshot,
  ): Promise<number> {
    const code = snapshot.currency;

    if (snapshot.source === 'derived') {
      return this.round(this.pricingService.calculate(plan, eurBase).totalPrice * Number(snapshot.rate), code);
    }

    const planBase = this.pricingService.calculate(plan).basePrice;
    const reference = snapshot.source === 'fixed' ? (snapshot.eurBase ?? planBase) : planBase;
    const current = eurBase ?? planBase;
    const amount = Number(snapshot.amount ?? 0);

    if (sameBase(current, reference)) {
      return amount;
    }

    const eurDelta =
      this.pricingService.calculate(plan, current).totalPrice -
      this.pricingService.calculate(plan, reference).totalPrice;
    const rate = snapshot.rate ?? (await this.requireRate(code));

    return Math.max(0, this.round(amount + eurDelta * rate, code));
  }

  /**
   * Addon price per plan billing period in `currency` (explicit addon price or EUR base price × today's rate),
   * rounded to the currency's minor units. EUR: `convertAddonPriceToPlanPeriod` (unchanged).
   *
   * @throws CurrencyPriceUnavailableException (400) when a rate is needed and none exists.
   */
  async addonPeriodPrice(
    addon: Pick<AddonEntity, 'id' | 'basePrice' | 'priceIntervalType' | 'priceIntervalValue' | 'pricingVariant'>,
    plan: Pick<ServicePlanEntity, 'billingIntervalType' | 'billingIntervalValue'>,
    currency: string | null | undefined,
    date?: Date | string,
  ): Promise<number> {
    const code = normalizeCurrency(currency);

    if (code === DEFAULT_CURRENCY) {
      return convertAddonPriceToPlanPeriod(addon, plan);
    }

    const eurBasePrice = Number(addon.basePrice ?? 0);
    const price = await this.currencyPricing.price(
      addonCatalogTarget(addon),
      addon.id,
      Number.isFinite(eurBasePrice) ? eurBasePrice : 0,
      code,
      { date },
    );

    return convertAddonPriceToPlanPeriod({ ...addon, basePrice: String(price.amount) }, plan, currencyMinorUnits(code));
  }

  /**
   * A non-catalog EUR amount (e.g. legacy provider usage cost) in `currency` at today's rate, rounded to the
   * currency's minor units. EUR: unchanged.
   *
   * @throws CurrencyPriceUnavailableException (400) without a rate.
   */
  async eurAmountIn(eurAmount: number, currency: string | null | undefined, date?: Date | string): Promise<number> {
    const code = normalizeCurrency(currency);

    if (code === DEFAULT_CURRENCY || eurAmount === 0) {
      return eurAmount;
    }

    return (await this.currencyPricing.deriveFromEur(eurAmount, code, { date })).amount;
  }

  private round(value: number, currency: string): number {
    return roundToDecimals(value, catalogPriceDecimals(CatalogPriceTargetType.SERVICE_PLAN, currency));
  }

  /**
   * Price per plan period of an addon added to an existing subscription in `currency`, on the subscription's frozen
   * basis: the explicit addon price in the currency if set, else the addon's EUR price × `rate` (the frozen rate of
   * the subscription or of the pending change). Preview and provisioning call this with the same rate, so they agree
   * and later FX moves never change the price. EUR: `convertAddonPriceToPlanPeriod` (unchanged).
   *
   * @throws CurrencyPriceUnavailableException (400) when no explicit price exists and `rate` is null.
   */
  async addonPeriodPriceAtRate(
    addon: Pick<AddonEntity, 'id' | 'basePrice' | 'priceIntervalType' | 'priceIntervalValue' | 'pricingVariant'>,
    plan: Pick<ServicePlanEntity, 'billingIntervalType' | 'billingIntervalValue'>,
    currency: string | null | undefined,
    rate: number | null,
  ): Promise<number> {
    const code = normalizeCurrency(currency);

    if (code === DEFAULT_CURRENCY) {
      return convertAddonPriceToPlanPeriod(addon, plan);
    }

    const eurBasePrice = Number(addon.basePrice ?? 0);
    const eur = Number.isFinite(eurBasePrice) ? eurBasePrice : 0;
    const [listed] = await this.currencyPricing.priceMany(
      addonCatalogTarget(addon),
      [{ targetId: addon.id, eurAmount: eur }],
      code,
      { allowMissing: true },
    );
    let basePrice: number;

    if (listed?.source === 'explicit') {
      basePrice = listed.amount;
    } else if (rate != null) {
      basePrice = roundToDecimals(eur * rate, catalogPriceDecimals(CatalogPriceTargetType.ADDON, code));
    } else {
      throw new CurrencyPriceUnavailableException(code, toBookingDate(null));
    }

    return convertAddonPriceToPlanPeriod({ ...addon, basePrice: String(basePrice) }, plan, currencyMinorUnits(code));
  }

  /**
   * Rate for addons added later to a subscription in `currency`: the frozen rate of its pricing snapshot; without one
   * (explicit-only basis) today's rate, which the caller freezes on the pending change (`frozen` = true). Null when
   * neither exists (then only explicit addon prices can be used).
   */
  async addonRateFor(
    currency: string | null | undefined,
    snapshot: SubscriptionCurrencyPricingSnapshot | null,
  ): Promise<{ rate: number; rateDate: string | null; frozen: boolean } | null> {
    const code = normalizeCurrency(currency);

    if (code === DEFAULT_CURRENCY) {
      return null;
    }

    if (snapshot?.currency === code && snapshot.rate != null) {
      return { rate: snapshot.rate, rateDate: snapshot.rateDate, frozen: false };
    }

    const today = await this.findRate(code);

    return today ? { rate: today.rate, rateDate: today.rateDate, frozen: true } : null;
  }

  private async findRate(currency: string, date?: Date | string) {
    return await this.fx.findRate(currency, toBookingDate(date ?? null), DEFAULT_CURRENCY).catch(() => null);
  }

  private async requireRate(currency: string): Promise<number> {
    const rate = await this.findRate(currency);

    if (!rate) {
      throw new CurrencyPriceUnavailableException(currency, toBookingDate(null));
    }

    return rate.rate;
  }
}
