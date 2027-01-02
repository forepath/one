import type { CatalogPriceDto } from '@decabill/tax-currency-api';
import {
  CATALOG_PRICES,
  catalogPriceDecimals,
  type CatalogPricesApi,
  CatalogPriceTargetType,
  CURRENCY_PRICING,
  type CurrencyPricingApi,
  roundToDecimals,
} from '@decabill/tax-currency-api';
import { normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Inject, BadRequestException, Injectable } from '@nestjs/common';

import type { ShippingQuoteStatus, ShippingUnavailableReason } from '../constants/shipping.constants';
import type { ShippingQuoteDto } from '../dto/shipping.dto';
import type { ShippingRateEntity } from '../entities/shipping-rate.entity';
import { ShippingZonesRepository } from '../repositories/shipping-zones.repository';

/** What a quote needs: the order currency, the destination country, the goods' weight and net value (in `currency`). */
export interface ShippingQuoteInput {
  currency: string;
  country: string | null | undefined;
  weightKg: number;
  goodsNet: number;
}

export interface ShippingQuote extends ShippingQuoteDto {
  zoneId: string | null;
  rateId: string | null;
}

/** What a customer sees before ordering: the zone's threshold and its cheapest rate in the order currency. */
export interface ShippingZoneTerms {
  /** Free from this net goods value (order currency); null: never free or no rate to the currency. */
  freeFromNet: number | null;
  /** Price of the lightest bracket (order currency); null without a price in the currency. */
  fromNet: number | null;
}

const UNAVAILABLE_MESSAGES: Record<ShippingUnavailableReason, string> = {
  country: 'We do not ship goods to this country',
  weight: 'The goods are too heavy to be shipped to this country',
  currency: 'Shipping cannot be priced in this currency right now',
};

/**
 * Shipping charge of one checkout component (an article order, a plan that ships goods): the zone of the destination
 * country, free from the zone's threshold (net goods value), else the smallest weight bracket that fits, priced in the
 * order currency (zone currency, explicit currency price, else the ECB rate). Without any active zone the tenant does
 * not charge shipping (`not_configured`).
 */
@Injectable()
export class ShippingQuoteService {
  constructor(
    private readonly zones: ShippingZonesRepository,
    @Inject(CATALOG_PRICES) private readonly catalogPrices: CatalogPricesApi,
    @Inject(CURRENCY_PRICING) private readonly currencyPricing: CurrencyPricingApi,
  ) {}

  async quote(input: ShippingQuoteInput): Promise<ShippingQuote> {
    const zones = await this.zones.findAll({ activeOnly: true });

    if (zones.length === 0) {
      return this.result('not_configured', 0, null);
    }

    const country = (input.country ?? '').trim().toUpperCase();
    const zone = zones.find((candidate) => candidate.countries.includes(country));

    if (!zone) {
      return this.unavailable('country', null);
    }

    const currency = normalizeCurrency(input.currency);
    const freeFrom = zone.freeFromNet === null || zone.freeFromNet === undefined ? null : Number(zone.freeFromNet);

    if (freeFrom !== null) {
      const threshold = await this.thresholdIn(zone.id, freeFrom, zone.currency, currency);

      if (threshold !== null && input.goodsNet >= threshold) {
        return { ...this.result('free', 0, zone.name), zoneId: zone.id };
      }
    }

    const rate = pickRate(await this.zones.ratesOf([zone.id]), input.weightKg);

    if (!rate) {
      return { ...this.unavailable('weight', zone.name), zoneId: zone.id };
    }

    const net = await this.priceIn(rate, zone.currency, currency);

    if (net === null) {
      return { ...this.unavailable('currency', zone.name), zoneId: zone.id };
    }

    return { ...this.result(net > 0 ? 'charged' : 'free', net, zone.name), zoneId: zone.id, rateId: rate.id };
  }

  /** Threshold and cheapest rate of the zone a quote used (shown in the order flow); nulls without a zone. */
  async termsOf(zoneId: string | null, currency: string): Promise<ShippingZoneTerms> {
    const zone = zoneId
      ? (await this.zones.findAll({ activeOnly: true })).find((candidate) => candidate.id === zoneId)
      : null;

    if (!zone) {
      return { freeFromNet: null, fromNet: null };
    }

    const target = normalizeCurrency(currency);
    const freeFrom = zone.freeFromNet === null || zone.freeFromNet === undefined ? null : Number(zone.freeFromNet);
    const lightest = pickRate(await this.zones.ratesOf([zone.id]), 0);

    return {
      freeFromNet: freeFrom === null ? null : await this.thresholdIn(zone.id, freeFrom, zone.currency, target),
      fromNet: lightest ? await this.priceIn(lightest, zone.currency, target) : null,
    };
  }

  /** Throws the customer-safe reason when goods cannot be shipped. */
  assertShippable(quote: ShippingQuote): void {
    if (quote.status === 'unavailable') {
      throw new BadRequestException(quote.message ?? UNAVAILABLE_MESSAGES.country);
    }
  }

  /** The zone's free-shipping threshold in `currency`: its own, a fixed currency threshold, else converted. */
  private async thresholdIn(
    zoneId: string,
    own: number,
    zoneCurrency: string,
    currency: string,
  ): Promise<number | null> {
    if (normalizeCurrency(zoneCurrency) === currency) {
      return own;
    }

    const explicit = await this.explicitPrice(CatalogPriceTargetType.SHIPPING_ZONE, zoneId, currency);

    return explicit ? money(explicit.amount, currency) : await this.convert(own, zoneCurrency, currency);
  }

  /** The rate's price in `currency`: its own (zone currency), an explicit currency price, else converted. */
  private async priceIn(rate: ShippingRateEntity, zoneCurrency: string, currency: string): Promise<number | null> {
    const own = Number(rate.priceNet);

    if (normalizeCurrency(zoneCurrency) === currency) {
      return money(own, currency);
    }

    const explicit = await this.explicitPrice(CatalogPriceTargetType.SHIPPING_RATE, rate.id, currency);

    if (explicit) {
      return money(explicit.amount, currency);
    }

    return await this.convert(own, zoneCurrency, currency);
  }

  private async explicitPrice(
    targetType: CatalogPriceTargetType,
    targetId: string,
    currency: string,
  ): Promise<CatalogPriceDto | undefined> {
    return (await this.catalogPrices.listForTargets(targetType, [targetId], currency)).get(targetId)?.[0];
  }

  private async convert(amount: number, from: string, to: string): Promise<number | null> {
    if (normalizeCurrency(from) === to) {
      return amount;
    }

    const converted = await this.currencyPricing
      .convert(amount, from, to, CatalogPriceTargetType.SHIPPING_RATE)
      .catch(() => null);

    return converted?.amount === null || converted?.amount === undefined ? null : money(converted.amount, to);
  }

  private result(status: ShippingQuoteStatus, net: number, zoneName: string | null): ShippingQuote {
    return { status, net, zoneName, zoneId: null, rateId: null };
  }

  private unavailable(reason: ShippingUnavailableReason, zoneName: string | null): ShippingQuote {
    return { ...this.result('unavailable', 0, zoneName), reason, message: UNAVAILABLE_MESSAGES[reason] };
  }
}

/** Amount rounded to the currency's minor units (as catalog prices are). */
function money(amount: number, currency: string): number {
  return roundToDecimals(amount, catalogPriceDecimals(CatalogPriceTargetType.SHIPPING_RATE, currency));
}

/** The smallest bracket whose maximum weight covers `weightKg` (an open bracket covers any weight). */
export function pickRate(rates: ShippingRateEntity[], weightKg: number): ShippingRateEntity | null {
  const sorted = [...rates].sort((a, b) => weightOrder(a) - weightOrder(b));

  return (
    sorted.find(
      (rate) => rate.maxWeightKg === null || rate.maxWeightKg === undefined || weightKg <= Number(rate.maxWeightKg),
    ) ?? null
  );
}

function weightOrder(rate: ShippingRateEntity): number {
  return rate.maxWeightKg === null || rate.maxWeightKg === undefined
    ? Number.POSITIVE_INFINITY
    : Number(rate.maxWeightKg);
}
