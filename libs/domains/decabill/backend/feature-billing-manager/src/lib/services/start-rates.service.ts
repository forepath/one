import {
  catalogPriceDecimals,
  type CatalogPriceTargetType,
  CURRENCY_PRICING,
  type CurrencyPricingApi,
  roundToDecimals,
} from '@decabill/tax-currency-api';
import { toBookingDate } from '@forepath/decabill/backend/util-booking-date';
import { CurrencyPriceUnavailableException } from '@forepath/decabill/backend/util-contributor-host';
import {
  currencyMinorUnits,
  DEFAULT_CURRENCY,
  normalizeCurrency,
  roundCurrencyAmount,
} from '@forepath/shared/shared/util-currency';
import { Inject, Injectable } from '@nestjs/common';

import {
  addonFirstCatalogTarget,
  addonSetupCatalogTarget,
  ignoresInfrastructureBase,
  planFirstCatalogTarget,
  planSetupCatalogTarget,
} from '../catalog/utils/customer-cloud-pricing.utils';
import {
  extractFirstBillingBasePrice,
  resolveSubscriptionBillingBaseOverride,
  type SubscriptionItemBillingContext,
} from '../catalog/utils/period-price.utils';
import type { AddonEntity } from '../entities/addon.entity';
import { BillingIntervalType, type ServicePlanEntity } from '../entities/service-plan.entity';
import type { SubscriptionAddonEntity } from '../entities/subscription-addon.entity';
import type { SubscriptionEntity } from '../entities/subscription.entity';
import { convertAddonPriceToPlanPeriod } from '../utils/addon-pricing.util';

import { PricingService } from './pricing.service';
import { ProviderServerTypesService } from './provider-server-types.service';

/** What a subscription or add-on costs at its start, next to its regular (renewal) price. Net. */
export interface StartRates {
  /** Charged once; null: no setup fee. */
  setupNet: number | null;
  /** Price per billing period during the first full interval; null: the regular price. */
  firstPeriodNet: number | null;
}

/** Start rates of one order: the plan's own and those of its add-ons (by add-on id). */
export interface OrderStartRates {
  plan: StartRates;
  addons: Record<string, StartRates>;
}

export interface OrderStartTotals extends OrderStartRates {
  setupNet: number;
  /** Price of the first interval; null when it is the regular one. */
  firstNet: number | null;
  regularNet: number;
}

export const NO_START_RATES: Readonly<StartRates> = Object.freeze({ setupNet: null, firstPeriodNet: null });

type RatedAddon = Pick<
  AddonEntity,
  'id' | 'setupFee' | 'firstBasePrice' | 'priceIntervalType' | 'priceIntervalValue' | 'pricingVariant'
>;

interface StartRateOptions {
  currency?: string | null;
  /** Frozen exchange rate of the subscription (add-ons added later); undefined: today's rate. */
  rate?: number | null;
  /** Price lists: a rate without a price in the currency is left out instead of refusing. Never for orders. */
  allowMissing?: boolean;
}

/**
 * Setup fee and first rate of plans and add-ons in a customer's currency: explicit prices first, else the EUR amount at
 * the exchange rate, like the regular prices. Expects pricing views (`planPricingViewFor`, `addonPricingViewFor`).
 */
@Injectable()
export class StartRatesService {
  constructor(
    private readonly pricing: PricingService,
    @Inject(CURRENCY_PRICING) private readonly currencyPricing: CurrencyPricingApi,
    private readonly serverTypes: ProviderServerTypesService,
  ) {}

  /** Start rates of a plan for a configuration (its server type sets the infrastructure base). */
  async order(params: {
    plan: ServicePlanEntity;
    currency?: string | null;
    configSnapshot: Record<string, unknown>;
    serviceType?: SubscriptionItemBillingContext['serviceType'];
  }): Promise<StartRates> {
    const { plan, currency, configSnapshot } = params;
    const eurFirstBase = extractFirstBillingBasePrice(configSnapshot);

    if (amountOf(plan.setupFee) === null && amountOf(plan.firstBasePrice) === null && eurFirstBase === undefined) {
      return { ...NO_START_RATES };
    }

    const eurBase = await resolveSubscriptionBillingBaseOverride(
      [{ configSnapshot, serviceType: params.serviceType ?? plan.serviceType ?? undefined }],
      plan,
      this.serverTypes,
    );

    return await this.plan(plan, { currency, eurBase, eurFirstBase });
  }

  /** Plan and add-ons of an order together: all setup fees and, if anything has a first rate, the first period price. */
  async orderTotals(params: {
    plan: ServicePlanEntity;
    eurBase?: number | null;
    eurFirstBase?: number | null;
    addons: RatedAddon[];
    /** Regular prices per period in `currency`. */
    regular: { plan: number; addons: Array<{ addonId: string; periodPrice: number | null }> };
    currency: string;
    allowMissing?: boolean;
    /** Negotiated amounts of the plan. */
    planRates?: Partial<StartRates>;
  }): Promise<OrderStartTotals> {
    const { addons, regular, currency, allowMissing } = params;
    const listed = await this.plan(params.plan, {
      currency,
      allowMissing,
      eurBase: params.eurBase,
      eurFirstBase: params.eurFirstBase,
    });
    const plan = { ...listed, ...params.planRates };
    let setupNet = plan.setupNet ?? 0;
    let firstNet = plan.firstPeriodNet ?? regular.plan;
    let regularNet = regular.plan;
    let rated = plan.firstPeriodNet !== null;
    const addonRates: Record<string, StartRates> = {};

    for (const addon of addons) {
      const price = regular.addons.find((line) => line.addonId === addon.id)?.periodPrice ?? 0;
      const rates = await this.addon(addon, params.plan, { currency, allowMissing });

      addonRates[addon.id] = rates;
      setupNet += rates.setupNet ?? 0;
      regularNet += price;
      firstNet += rates.firstPeriodNet ?? price;
      rated ||= rates.firstPeriodNet !== null;
    }

    const round = (net: number) => roundCurrencyAmount(net, currency);

    return {
      plan,
      addons: addonRates,
      setupNet: round(setupNet),
      firstNet: rated && round(firstNet) !== round(regularNet) ? round(firstNet) : null,
      regularNet: round(regularNet),
    };
  }

  /**
   * With an infrastructure base (server type), the first price differs from the regular price of that server type by
   * the same amount as in the plan. `eurFirstBase` is a known cost of the first period, which gets the plan's margins.
   */
  async plan(
    plan: ServicePlanEntity,
    options: StartRateOptions & { eurBase?: number | null; eurFirstBase?: number | null } = {},
  ): Promise<StartRates> {
    // One-time plans have a single price.
    if (plan.billingIntervalType === BillingIntervalType.ONCE) {
      return { ...NO_START_RATES };
    }

    const base = ignoresInfrastructureBase(plan) ? undefined : (options.eurBase ?? undefined);
    const setup = amountOf(plan.setupFee);
    const knownFirst = ignoresInfrastructureBase(plan) ? null : (options.eurFirstBase ?? null);
    // A known first cost equal to the regular one means no first price, whatever the plan shows as its own.
    const first = knownFirst === null ? amountOf(plan.firstBasePrice) : knownFirst === base ? null : knownFirst;

    return {
      setupNet: positive(await this.amountIn(planSetupCatalogTarget(plan), plan.id, setup, options)),
      firstPeriodNet:
        first === null
          ? null
          : await this.amountIn(
              planFirstCatalogTarget(plan),
              base === undefined && knownFirst === null ? plan.id : null,
              this.firstTotal(plan, first, knownFirst === null ? base : undefined),
              options,
            ),
    };
  }

  async addon(
    addon: RatedAddon,
    plan: Pick<ServicePlanEntity, 'billingIntervalType' | 'billingIntervalValue'>,
    options: StartRateOptions = {},
  ): Promise<StartRates> {
    if (plan.billingIntervalType === BillingIntervalType.ONCE) {
      return { ...NO_START_RATES };
    }

    const first = await this.amountIn(
      addonFirstCatalogTarget(addon),
      addon.id,
      amountOf(addon.firstBasePrice),
      options,
    );

    return {
      setupNet: positive(
        await this.amountIn(addonSetupCatalogTarget(addon), addon.id, amountOf(addon.setupFee), options),
      ),
      firstPeriodNet:
        first === null
          ? null
          : convertAddonPriceToPlanPeriod(
              { ...addon, basePrice: String(first) },
              plan,
              currencyMinorUnits(normalizeCurrency(options.currency)),
            ),
    };
  }

  private firstTotal(plan: ServicePlanEntity, firstBase: number, eurBase: number | undefined): number {
    const planBase = this.pricing.calculate(plan).basePrice;
    const base = eurBase === undefined ? firstBase : Math.max(0, eurBase + firstBase - planBase);

    return this.pricing.calculate({ ...plan, basePrice: String(base) }).totalPrice;
  }

  private async amountIn(
    target: CatalogPriceTargetType,
    targetId: string | null,
    eurAmount: number | null,
    options: StartRateOptions,
  ): Promise<number | null> {
    if (eurAmount === null) {
      return null;
    }

    const code = normalizeCurrency(options.currency);

    if (code === DEFAULT_CURRENCY) {
      return eurAmount;
    }

    const [price] = await this.currencyPricing.priceMany(target, [{ targetId, eurAmount }], code, {
      allowMissing: true,
    });

    if (price && (options.rate === undefined || price.source === 'explicit')) {
      return price.amount;
    }

    if (options.rate != null) {
      return roundToDecimals(eurAmount * options.rate, catalogPriceDecimals(target, code));
    }

    if (options.allowMissing) {
      return null;
    }

    throw new CurrencyPriceUnavailableException(code, toBookingDate(null));
  }
}

/** Start rates as stored on an add-on row (nothing for add-ons without). */
export function addonStartRateColumns(
  rates: Readonly<StartRates> | undefined,
): Pick<SubscriptionAddonEntity, 'setupFeeSnapshot' | 'firstUnitPriceSnapshot'> {
  return {
    ...(rates?.setupNet != null ? { setupFeeSnapshot: String(rates.setupNet) } : {}),
    ...(rates?.firstPeriodNet != null ? { firstUnitPriceSnapshot: String(rates.firstPeriodNet) } : {}),
  };
}

/** Start rates of the plan as stored on the subscription. */
export function subscriptionStartRateColumns(
  rates: Readonly<StartRates> | undefined,
): Pick<SubscriptionEntity, 'setupFeeNet' | 'firstPeriodNet'> {
  return {
    ...(rates?.setupNet != null ? { setupFeeNet: String(rates.setupNet) } : {}),
    ...(rates?.firstPeriodNet != null ? { firstPeriodNet: String(rates.firstPeriodNet) } : {}),
  };
}

function amountOf(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }

  const parsed = Number(value);

  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

const positive = (value: number | null) => (value !== null && value > 0 ? value : null);
