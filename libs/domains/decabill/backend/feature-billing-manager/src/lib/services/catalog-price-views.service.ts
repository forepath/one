import { CUSTOMER_CURRENCIES, type CustomerCurrenciesApi } from '@decabill/profiles-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { DEFAULT_CURRENCY, isKnownCurrency, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Inject, BadRequestException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import {
  CatalogPriceTargetType,
  CUSTOMER_CLOUD_CATALOG_TARGET,
  RATE_PRICE_TARGET_TYPES,
} from '../constants/catalog-price.constants';
import type { CatalogCurrencyPriceDto, CatalogPriceDto, CatalogPriceInputDto } from '../dto/catalog-price.dto';

import { CatalogPricesService } from './catalog-prices.service';
import { CurrencyPricingService } from './currency-pricing.service';

/** Explicit prices and the effective price per currency of one catalog item (admin responses). */
export interface CatalogPriceViews {
  prices: CatalogPriceDto[];
  currencyPrices: CatalogCurrencyPriceDto[];
}

export interface CatalogPriceViewItem {
  targetId: string;
  /** Canonical EUR amount of the item (`null`: no price, e.g. an addon without base price). */
  eurAmount: number | null;
}

const EMPTY_VIEWS: CatalogPriceViews = Object.freeze({ prices: [], currencyPrices: [] }) as CatalogPriceViews;

/**
 * Per-currency price views for the catalog admin APIs (plans, addons, meters, meter overrides, promotions): the
 * explicit prices of an item plus a preview of the effective price in every relevant currency (explicit, or derived
 * from EUR at today's ECB rate; `null` without a rate). Relevant currencies are the explicit ones plus the currencies
 * in use by the tenant (its default customer currency and its customers' billing currencies). EUR-only tenants get
 * empty lists without any exchange rate lookup.
 */
@Injectable()
export class CatalogPriceViewsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly catalogPrices: CatalogPricesService,
    private readonly currencyPricing: CurrencyPricingService,
    @Inject(CUSTOMER_CURRENCIES) private readonly customerCurrency: CustomerCurrenciesApi,
  ) {}

  /** Non-EUR currencies used by the current tenant: default customer currency and customers' billing currencies. */
  async currenciesInUse(): Promise<string[]> {
    const out = new Set<string>();
    const tenantDefault = this.customerCurrency.tenantDefaultCurrency();

    if (tenantDefault !== DEFAULT_CURRENCY) {
      out.add(tenantDefault);
    }

    const rows: Array<{ currency: string }> = await this.dataSource.query(
      `SELECT DISTINCT UPPER(p.billing_currency) AS currency
       FROM billing_customer_profiles p JOIN users u ON u.id = p.user_id
       WHERE u.tenant_id = $1 AND p.billing_currency IS NOT NULL AND UPPER(p.billing_currency) <> 'EUR'`,
      [getRequiredTenantId()],
    );

    for (const row of rows ?? []) {
      const code = normalizeCurrency(row.currency, '');

      if (isKnownCurrency(code) && code !== DEFAULT_CURRENCY) {
        out.add(code);
      }
    }

    return [...out].sort();
  }

  /**
   * Views for many items of one type (one explicit-price query, one pricing call per currency).
   *
   * @param inUse currencies in use (pass when mapping several lists in one request; looked up otherwise).
   */
  async forTargets(
    targetType: CatalogPriceTargetType,
    items: CatalogPriceViewItem[],
    inUse?: string[],
  ): Promise<Map<string, CatalogPriceViews>> {
    const out = new Map<string, CatalogPriceViews>();

    if (items.length === 0) {
      return out;
    }

    const explicit = await this.catalogPrices.listForTargets(
      targetType,
      items.map((item) => item.targetId),
    );
    const currencies = new Set(inUse ?? (await this.currenciesInUse()));

    for (const prices of explicit.values()) {
      for (const price of prices) {
        currencies.add(price.currency);
      }
    }

    const priced = items.filter((item) => item.eurAmount !== null && item.eurAmount !== undefined);
    const byCurrency = new Map<string, Map<string, CatalogCurrencyPriceDto>>();

    for (const currency of [...currencies].sort()) {
      const results = await this.currencyPricing.priceMany(
        targetType,
        priced.map((item) => ({ targetId: item.targetId, eurAmount: Number(item.eurAmount) })),
        currency,
        { allowMissing: true },
      );
      const perItem = new Map<string, CatalogCurrencyPriceDto>();

      priced.forEach((item, index) => perItem.set(item.targetId, toCurrencyPrice(currency, results[index])));
      byCurrency.set(currency, perItem);
    }

    for (const item of items) {
      const currencyPrices: CatalogCurrencyPriceDto[] = [];

      for (const perItem of byCurrency.values()) {
        const price = perItem.get(item.targetId);

        if (price) {
          currencyPrices.push(price);
        }
      }

      out.set(item.targetId, { prices: explicit.get(item.targetId) ?? [], currencyPrices });
    }

    return out;
  }

  /** Views of one item. */
  async forTarget(
    targetType: CatalogPriceTargetType,
    targetId: string,
    eurAmount: number | null,
    inUse?: string[],
  ): Promise<CatalogPriceViews> {
    return (await this.forTargets(targetType, [{ targetId, eurAmount }], inUse)).get(targetId) ?? EMPTY_VIEWS;
  }

  /**
   * Effective prices of an EUR amount in the currencies in use plus `currencies` (explicit prices of `targetId` win).
   * For editors: the derived price of items not saved yet or of an EUR price being edited.
   */
  async preview(
    targetType: CatalogPriceTargetType,
    eurAmount: number,
    currencies: string[] = [],
    targetId?: string | null,
  ): Promise<CatalogCurrencyPriceDto[]> {
    // Project and employee rates are no catalog items (employee rates are admin-only HR data): never previewed here.
    if (RATE_PRICE_TARGET_TYPES.has(targetType)) {
      throw new BadRequestException(`Unknown price target type ${String(targetType)}`);
    }

    const codes = new Set(await this.currenciesInUse());

    for (const code of currencies) {
      const normalized = normalizeCurrency(code, '');

      if (isKnownCurrency(normalized) && normalized !== DEFAULT_CURRENCY) {
        codes.add(normalized);
      }
    }

    const out: CatalogCurrencyPriceDto[] = [];

    for (const currency of [...codes].sort()) {
      const [price] = await this.currencyPricing.priceMany(
        targetType,
        [{ targetId: targetId ?? null, eurAmount }],
        currency,
        { allowMissing: true },
      );

      out.push(toCurrencyPrice(currency, price));
    }

    return out;
  }

  /**
   * Validates explicit prices of an editor save before the item is written (known currency other than EUR, amount
   * ≥ 0 with the currency's decimals, each currency once). Returns the normalized prices.
   *
   * @throws BadRequestException
   */
  validateInput(
    targetType: CatalogPriceTargetType,
    prices: CatalogPriceInputDto[] | null | undefined,
    baseCurrency?: string,
  ): Array<{ currency: string; amount: number }> {
    const validated = (prices ?? []).map((p) =>
      this.catalogPrices.validatePrice(targetType, p.currency, p.amount, baseCurrency),
    );
    const seen = new Set<string>();

    for (const price of validated) {
      if (seen.has(price.currency)) {
        throw new BadRequestException(`Currency ${price.currency} is listed more than once`);
      }

      seen.add(price.currency);
    }

    return validated;
  }

  /** Replaces the explicit prices of an item when `prices` was sent (`undefined` keeps them). */
  async save(
    targetType: CatalogPriceTargetType,
    targetId: string,
    prices: CatalogPriceInputDto[] | null | undefined,
    baseCurrency?: string,
  ): Promise<void> {
    if (prices === undefined) {
      return;
    }

    await this.catalogPrices.replaceAll(targetType, targetId, prices ?? [], undefined, baseCurrency);
  }

  /** Removes all explicit prices of deleted items (no foreign key on `billing_catalog_prices`). */
  async deleteForTargets(
    targetType: CatalogPriceTargetType,
    targetIds: Array<string | null | undefined>,
  ): Promise<void> {
    const customerCloudTarget = CUSTOMER_CLOUD_CATALOG_TARGET[targetType];

    for (const targetId of new Set(targetIds)) {
      if (targetId) {
        await this.catalogPrices.deleteForTarget(targetType, targetId);

        // The customer cloud price set of the same item goes with it.
        if (customerCloudTarget) {
          await this.catalogPrices.deleteForTarget(customerCloudTarget, targetId);
        }
      }
    }
  }
}

/** Whether two lists of explicit prices are the same (order ignored). */
export function sameCatalogPrices(
  a: ReadonlyArray<{ currency: string; amount: number }>,
  b: ReadonlyArray<{ currency: string; amount: number }>,
): boolean {
  if (a.length !== b.length) {
    return false;
  }

  const byCurrency = new Map(a.map((price) => [price.currency, Number(price.amount)]));

  return b.every((price) => byCurrency.get(price.currency) === Number(price.amount));
}

function toCurrencyPrice(
  currency: string,
  price: Awaited<ReturnType<CurrencyPricingService['price']>> | null | undefined,
): CatalogCurrencyPriceDto {
  if (!price) {
    return { currency, amount: null, source: null };
  }

  return {
    currency,
    amount: price.amount,
    source: price.source === 'explicit' ? 'explicit' : 'derived',
    ...(price.rate !== undefined ? { rate: price.rate } : {}),
    ...(price.rateDate !== undefined ? { rateDate: price.rateDate } : {}),
  };
}
