import { type ExchangeRatesApi, EXCHANGE_RATES } from '@decabill/tax-currency-api';
import { isoToday } from '@forepath/decabill/backend/util-booking-date';
import { type ServerTypeCatalogOptions, ServerTypeDto } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, HttpException, Injectable, Logger, Optional, Inject } from '@nestjs/common';
import { type EntityManager } from 'typeorm';

import { ProviderCatalogDispatchService } from './provider-catalog-dispatch.service';

/** Currency of plans, subscriptions and every price derived from provider catalogs. */
export const PROVIDER_PRICE_TARGET_CURRENCY = 'EUR';

/**
 * Thrown when a server type's catalog price is in another currency than EUR and no exchange rate is available.
 * Callers that charge money (orders, config changes, recalculation) must not fall back to the foreign amount.
 */
export class ProviderPriceUnavailableException extends BadRequestException {
  constructor(serverTypeId: string, currency: string) {
    super(
      `Price of server type ${serverTypeId} is in ${currency} and no exchange rate to ${PROVIDER_PRICE_TARGET_CURRENCY} is available; try again later`,
    );
  }
}

/**
 * Thrown when a provider catalog cannot be read: missing credentials (e.g. no `HETZNER_API_TOKEN` in the tenant),
 * provider outage, plugin failure. Still a 400 for callers that need the catalog (orders, config changes, charging);
 * display paths (subscription lists, overviews, public "from" prices) treat it like an unavailable price, so one
 * unconfigured provider never breaks whole pages.
 */
export class ProviderCatalogUnavailableException extends BadRequestException {
  constructor(
    readonly providerId: string,
    reason: string,
  ) {
    super(reason);
  }
}

/**
 * Fetches server types with pricing from provisioning providers.
 * Used by the billing console to show server type dropdowns with price and to auto-set base price.
 *
 * Plans and subscriptions are EUR: catalogs in another currency (declared by the provider module, e.g. USD for
 * DigitalOcean) are converted into EUR at today's rate (latest ECB/manual rate of at most 14 days). Without a rate the
 * prices are left out and the type is marked `priceUnavailable` (never the foreign amount as EUR).
 */
@Injectable()
export class ProviderServerTypesService {
  private readonly logger = new Logger(ProviderServerTypesService.name);

  constructor(
    private readonly catalogDispatch: ProviderCatalogDispatchService,
    @Optional() @Inject(EXCHANGE_RATES) private readonly fx?: ExchangeRatesApi<EntityManager>,
  ) {}

  async getServerTypes(
    providerId: string,
    providerDefaults?: Record<string, string>,
    options?: ServerTypeCatalogOptions,
  ): Promise<ServerTypeDto[]> {
    const types = await this.readCatalog(providerId, providerDefaults, options);
    const declared = this.declaredCurrency(providerId);
    let rate: number | null | undefined;
    const out: ServerTypeDto[] = [];

    for (const type of types) {
      const currency = (type.currency || declared).trim().toUpperCase();

      if (currency === PROVIDER_PRICE_TARGET_CURRENCY) {
        out.push(type);
        continue;
      }

      if (type.priceMonthly == null && type.priceHourly == null) {
        out.push({ ...type, currency: PROVIDER_PRICE_TARGET_CURRENCY });
        continue;
      }

      if (rate === undefined) {
        rate = await this.rateToTarget(currency);

        if (rate === null) {
          this.logger.warn(
            `Provider ${providerId} prices are in ${currency} without an exchange rate to ${PROVIDER_PRICE_TARGET_CURRENCY}; prices unavailable`,
          );
        }
      }

      const { priceMonthly, priceHourly, ...rest } = type;
      const original = {
        providerCurrency: currency,
        ...(priceMonthly != null ? { providerPriceMonthly: priceMonthly } : {}),
        ...(priceHourly != null ? { providerPriceHourly: priceHourly } : {}),
      };

      if (rate === null) {
        out.push({ ...rest, currency: PROVIDER_PRICE_TARGET_CURRENCY, ...original, priceUnavailable: true });
        continue;
      }

      out.push({
        ...rest,
        ...(priceMonthly != null ? { priceMonthly: roundTo(priceMonthly / rate, 4) } : {}),
        ...(priceHourly != null ? { priceHourly: roundTo(priceHourly / rate, 6) } : {}),
        currency: PROVIDER_PRICE_TARGET_CURRENCY,
        ...original,
      });
    }

    return out;
  }

  /** Provider catalog; every provider failure surfaces as {@link ProviderCatalogUnavailableException}. */
  private async readCatalog(
    providerId: string,
    providerDefaults?: Record<string, string>,
    options?: ServerTypeCatalogOptions,
  ): Promise<ServerTypeDto[]> {
    try {
      return options
        ? await this.catalogDispatch.getServerTypes(providerId, providerDefaults, options)
        : await this.catalogDispatch.getServerTypes(providerId, providerDefaults);
    } catch (error) {
      if (error instanceof ProviderCatalogUnavailableException) {
        throw error;
      }

      // HTTP errors carry a client-safe message (e.g. missing credentials); anything else stays generic.
      const reason =
        error instanceof HttpException ? error.message : `The ${providerId} server type catalog is unavailable`;

      this.logger.warn(`Server type catalog of ${providerId} unavailable: ${(error as Error)?.message ?? error}`);

      throw new ProviderCatalogUnavailableException(providerId, reason);
    }
  }

  /** Whether the provider's catalog prices have to be converted into EUR (FX-dependent prices). */
  isConvertedCatalog(providerId: string): boolean {
    return this.declaredCurrency(providerId) !== PROVIDER_PRICE_TARGET_CURRENCY;
  }

  /** Whether server types and prices of the provider depend on the region. */
  isRegionalCatalog(providerId: string): boolean {
    return this.catalogDispatch.hasRegionalCatalog?.(providerId) === true;
  }

  private declaredCurrency(providerId: string): string {
    return this.catalogDispatch.catalogCurrency?.(providerId) ?? PROVIDER_PRICE_TARGET_CURRENCY;
  }

  /** Units of `currency` per 1 EUR today, or `null` without a rate. */
  private async rateToTarget(currency: string): Promise<number | null> {
    if (!this.fx) {
      return null;
    }

    const found = await this.fx.findRate(currency, isoToday(), PROVIDER_PRICE_TARGET_CURRENCY);

    return found && Number.isFinite(found.rate) && found.rate > 0 ? found.rate : null;
  }
}

function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;

  return Math.round(value * factor) / factor;
}
