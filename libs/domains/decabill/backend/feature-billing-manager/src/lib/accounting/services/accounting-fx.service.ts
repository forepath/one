import { addDays } from '@forepath/shared/shared/util-iso-dates';
import { BadRequestException, Injectable, Logger, Optional } from '@nestjs/common';
import { Brackets, DataSource, EntityManager, LessThanOrEqual } from 'typeorm';

import { ProviderModuleRegistryService } from '../../services/provider-module-registry.service';
import { child, children, parseXml, attributeOf } from '../bank-import/parsers/safe-xml';
import { AccountingFxRateEntity } from '../entities/accounting-fx-rate.entity';

import { AccountingConfigService } from './accounting-config.service';

const MAX_FEED_BYTES = 256 * 1024;
/** The 90-day history feed (one-time backfill) is larger than the daily one. */
const MAX_HISTORY_FEED_BYTES = 2 * 1024 * 1024;
const MAX_RATE_AGE_DAYS = 14;
const ECB_DAILY_FEED = 'eurofxref-daily.xml';
const ECB_HISTORY_FEED = 'eurofxref-hist-90d.xml';

export interface FxRate {
  /** Units of the converted currency per 1 target currency. */
  rate: number;
  rateDate: string;
  source: 'ecb' | 'manual';
}

/** Amount that could not be converted (no rate of at most 14 days before its date). */
export interface FxUnconverted {
  currency: string;
  amount: number;
}

/**
 * Converts many amounts into one target currency without throwing: rates are looked up once per currency and date;
 * amounts without a rate return `null` and are collected in `unconverted` (per currency) so a report can leave them
 * out and say so instead of inventing figures.
 */
export class FxConversionBatch {
  private readonly rates = new Map<string, Promise<FxRate | null>>();
  private readonly missing = new Map<string, number>();

  constructor(
    private readonly fx: AccountingFxService,
    /** Target currency (ISO 4217). */
    readonly currency: string,
    private readonly manager?: EntityManager,
  ) {}

  /** `amount` in `currency` on `date` (YYYY-MM-DD) in the target currency, cent-rounded; `null` without a rate. */
  async convert(amount: number, currency: string | null | undefined, date: string): Promise<number | null> {
    const value = Number(amount) || 0;
    const cur = (currency || this.currency).trim().toUpperCase();

    if (cur === this.currency || value === 0) {
      return roundCents(value);
    }

    const key = `${cur}|${date}`;
    let lookup = this.rates.get(key);

    if (!lookup) {
      lookup = this.fx.findRate(cur, date, this.currency, this.manager);
      this.rates.set(key, lookup);
    }

    const rate = await lookup;

    if (!rate) {
      this.missing.set(cur, roundCents((this.missing.get(cur) ?? 0) + value));

      return null;
    }

    return roundCents(value / rate.rate);
  }

  /** Sum of converted amounts (unconvertible ones are left out and recorded). */
  async sum(items: Iterable<{ amount: number | string | null; currency: string | null; date: string }>) {
    let total = 0;

    for (const item of items) {
      total += (await this.convert(Number(item.amount ?? 0), item.currency, item.date)) ?? 0;
    }

    return roundCents(total);
  }

  /** Amounts left out per currency (sorted by currency). */
  unconverted(): FxUnconverted[] {
    return [...this.missing.entries()]
      .filter(([, amount]) => amount !== 0)
      .map(([currency, amount]) => ({ currency, amount }))
      .sort((a, b) => a.currency.localeCompare(b.currency));
  }
}

function roundCents(value: number): number {
  const cents = Math.round(Math.abs(value) * 100);

  return (value < 0 ? -cents : cents) / 100;
}

export interface FxConversion {
  /** Units of document currency per 1 functional currency. */
  rate: number;
  functionalAmount: number;
  rateDate: string;
  source: 'ecb' | 'manual' | 'identity';
}

/**
 * Exchange rates. ECB euro reference rates are fetched by a scheduled job; manual rates override them for the same
 * date. Conversions use the latest rate on or before the booking date (max. 14 days old).
 */
@Injectable()
export class AccountingFxService {
  private readonly logger = new Logger(AccountingFxService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: AccountingConfigService,
    @Optional() private readonly providerModules?: ProviderModuleRegistryService,
  ) {}

  async convert(amount: number, currency: string, date: string, manager?: EntityManager): Promise<FxConversion> {
    const functional = this.functionalCurrency();
    const cur = currency.toUpperCase();

    if (cur === functional) {
      return { rate: 1, functionalAmount: amount, rateDate: date, source: 'identity' };
    }

    const rate = await this.getRate(cur, date, manager);

    return {
      rate: rate.rate,
      functionalAmount: Math.round((amount / rate.rate) * 100) / 100,
      rateDate: rate.rateDate,
      source: rate.source,
    };
  }

  /** Rate as units of `currency` per 1 functional currency (cross rate over EUR when the functional currency isn't EUR). */
  async getRate(currency: string, date: string, manager?: EntityManager): Promise<FxRate> {
    const rate = await this.findRate(currency, date, this.functionalCurrency(), manager);

    if (!rate) {
      throw new BadRequestException(`No exchange rate for ${currency.toUpperCase()} on or before ${date}`);
    }

    return rate;
  }

  /**
   * Units of `currency` per 1 `target` on `date` (latest rate on or before it, at most 14 days old; cross rate over
   * EUR), or `null` when there is none. `target` defaults to the functional currency of the current tenant.
   */
  async findRate(currency: string, date: string, target?: string, manager?: EntityManager): Promise<FxRate | null> {
    const cur = currency.trim().toUpperCase();
    const to = (target ?? this.functionalCurrency()).trim().toUpperCase();

    if (cur === to) {
      return { rate: 1, rateDate: date, source: 'ecb' };
    }

    const perEur = await this.lookupPerEur(cur, date, manager);
    const targetPerEur = perEur ? await this.lookupPerEur(to, date, manager) : null;

    if (!perEur || !targetPerEur) {
      return null;
    }

    if (to === 'EUR') {
      return perEur;
    }

    return {
      rate: Math.round((perEur.rate / targetPerEur.rate) * 1e8) / 1e8,
      rateDate: perEur.rateDate < targetPerEur.rateDate ? perEur.rateDate : targetPerEur.rateDate,
      source: perEur.source === 'manual' || targetPerEur.source === 'manual' ? 'manual' : 'ecb',
    };
  }

  /** Converter into `target` (default: the functional currency of the current tenant). */
  batch(target?: string, manager?: EntityManager): FxConversionBatch {
    return new FxConversionBatch(this, (target ?? this.functionalCurrency()).trim().toUpperCase(), manager);
  }

  /**
   * Latest rate per currency (units per 1 EUR) on or before `date`, at most 14 days old; a manual rate wins over the ECB
   * rate of the same day. Sorted by currency. Public data (ECB reference rates and the operator's manual rates).
   */
  async currentRates(date: string): Promise<Array<{ currency: string; rate: number; rateDate: string }>> {
    const rows: Array<{ currency: string; rate: string; rate_date: string }> = await this.dataSource.query(
      `SELECT DISTINCT ON (currency) currency, rate, rate_date::text AS rate_date
         FROM billing_accounting_fx_rates
        WHERE rate_date <= $1::date AND rate_date >= $1::date - ${MAX_RATE_AGE_DAYS}
        ORDER BY currency, rate_date DESC, (source = 'manual') DESC`,
      [date],
    );

    return rows.map((r) => ({ currency: r.currency, rate: Number(r.rate), rateDate: r.rate_date }));
  }

  /** Functional currency of the current tenant (settings are tenant-scoped). */
  functionalCurrency(): string {
    return (this.config.getConfig().functionalCurrency || 'EUR').trim().toUpperCase();
  }

  /**
   * Whether exchange rates are needed at all: a document or inventory article in another currency than EUR exists, a
   * customer billing currency or subscription currency other than EUR exists, an explicit per-currency catalog price
   * exists (`billing_catalog_prices` never holds EUR), an active service type uses a provider whose catalog is not in
   * EUR (e.g. DigitalOcean in USD), or a configured currency given by the caller per tenant (functional currency,
   * `BILLING_DEFAULT_CURRENCY`) is not EUR. EUR-only installations skip the ECB fetch.
   */
  async ratesNeeded(functionalCurrencies: string[] = []): Promise<boolean> {
    if (functionalCurrencies.some((c) => ((c ?? '').trim().toUpperCase() || 'EUR') !== 'EUR')) {
      return true;
    }

    const foreignCatalogProviders = (this.providerModules?.list() ?? [])
      .filter((m) => (m.catalogCurrency || 'EUR').trim().toUpperCase() !== 'EUR')
      .map((m) => m.id);
    const providerCheck = foreignCatalogProviders.length
      ? `
            OR EXISTS (SELECT 1 FROM billing_service_types
                       WHERE is_active AND (provider = ANY($1::text[]) OR allowed_providers ?| $1::text[]))`
      : '';
    const [row] = await this.dataSource.query(
      `SELECT (EXISTS (SELECT 1 FROM billing_invoices WHERE UPPER(currency) <> 'EUR')
            OR EXISTS (SELECT 1 FROM billing_supplier_invoices WHERE UPPER(currency) <> 'EUR')
            OR EXISTS (SELECT 1 FROM billing_offers WHERE UPPER(currency) <> 'EUR')
            OR EXISTS (SELECT 1 FROM billing_projects WHERE UPPER(currency) <> 'EUR')
            OR EXISTS (SELECT 1 FROM billing_inventory_articles WHERE UPPER(currency) <> 'EUR')
            OR EXISTS (SELECT 1 FROM billing_employee_profiles
                       WHERE hourly_cost_rate_currency IS NOT NULL AND UPPER(hourly_cost_rate_currency) <> 'EUR')
            OR EXISTS (SELECT 1 FROM billing_customer_profiles
                       WHERE billing_currency IS NOT NULL AND UPPER(billing_currency) <> 'EUR')
            OR EXISTS (SELECT 1 FROM billing_subscriptions WHERE UPPER(currency) <> 'EUR')
            OR EXISTS (SELECT 1 FROM billing_catalog_prices)${providerCheck}) AS needed`,
      ...(foreignCatalogProviders.length ? [[foreignCatalogProviders]] : []),
    );

    return Boolean(row?.needed);
  }

  async listRates(params: {
    currency?: string;
    from?: string;
    to?: string;
    /** Matches the currency code, the source or the date (text); `searchCodes` widen it by currency. */
    search?: string;
    searchCodes?: string[];
    limit: number;
    offset: number;
  }) {
    const qb = this.dataSource
      .getRepository(AccountingFxRateEntity)
      .createQueryBuilder('r')
      .orderBy('r.rateDate', 'DESC')
      .addOrderBy('r.currency', 'ASC')
      .take(params.limit)
      .skip(params.offset);

    if (params.currency) {
      qb.andWhere('r.currency = :currency', { currency: params.currency.toUpperCase() });
    }

    if (params.from) {
      qb.andWhere('r.rate_date >= :from', { from: params.from });
    }

    if (params.to) {
      qb.andWhere('r.rate_date <= :to', { to: params.to });
    }

    const search = params.search?.trim();

    if (search) {
      const codes = (params.searchCodes ?? []).filter((code) => /^[A-Z]{3}$/.test(code));
      const like = `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

      qb.andWhere(
        new Brackets((where) => {
          where
            .where('r.currency ILIKE :like', { like })
            .orWhere('r.source ILIKE :like', { like })
            .orWhere('CAST(r.rate_date AS text) LIKE :like', { like });

          if (codes.length > 0) {
            where.orWhere('r.currency IN (:...codes)', { codes });
          }
        }),
      );
    }

    const [items, total] = await qb.getManyAndCount();

    return { items, total };
  }

  /** Manual rate (units of `currency` per 1 EUR), overriding the ECB rate of that date. */
  async setManualRate(
    currency: string,
    rateDate: string,
    rate: number,
    userId: string | null,
  ): Promise<AccountingFxRateEntity> {
    const cur = currency.toUpperCase();

    if (!/^[A-Z]{3}$/.test(cur) || cur === 'EUR') {
      throw new BadRequestException('Currency must be a 3-letter ISO code other than EUR');
    }

    if (!Number.isFinite(rate) || rate <= 0 || rate > 1e7) {
      throw new BadRequestException('Rate must be a positive number');
    }

    await this.dataSource.query(
      `INSERT INTO billing_accounting_fx_rates (currency, rate_date, rate, source, created_by_user_id)
       VALUES ($1, $2, $3, 'manual', $4)
       ON CONFLICT (currency, rate_date, source) DO UPDATE SET rate = EXCLUDED.rate, created_by_user_id = EXCLUDED.created_by_user_id`,
      [cur, rateDate, rate, userId],
    );

    return (await this.dataSource
      .getRepository(AccountingFxRateEntity)
      .findOne({ where: { currency: cur, rateDate, source: 'manual' } }))!;
  }

  /**
   * Fetches the ECB reference rates feed and stores them. Returns the number of rates stored. The first fetch (no ECB
   * rate stored yet) reads the 90-day history feed of the same location, so recent documents can be converted too.
   */
  async fetchEcbRates(): Promise<number> {
    const { ecbRatesUrl, fxSource } = this.config.getConfig();

    if (fxSource !== 'ecb') {
      return 0;
    }

    const historyUrl = ecbRatesUrl.endsWith(`/${ECB_DAILY_FEED}`)
      ? ecbRatesUrl.slice(0, -ECB_DAILY_FEED.length) + ECB_HISTORY_FEED
      : null;
    const backfill = historyUrl !== null && !(await this.hasEcbRates());
    const url = backfill ? historyUrl : ecbRatesUrl;
    const maxBytes = backfill ? MAX_HISTORY_FEED_BYTES : MAX_FEED_BYTES;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);

    try {
      const response = await fetch(url, { signal: controller.signal, redirect: 'error' });

      if (!response.ok) {
        throw new Error(`ECB feed returned HTTP ${response.status}`);
      }

      const declared = Number(response.headers.get('content-length') ?? 0);

      if (declared > maxBytes) {
        throw new Error('ECB feed too large');
      }

      const body = Buffer.from(await response.arrayBuffer());

      if (body.length > maxBytes) {
        throw new Error('ECB feed too large');
      }

      const rates = this.parseEcbFeed(body.toString('utf8'));

      for (const r of rates) {
        await this.dataSource.query(
          `INSERT INTO billing_accounting_fx_rates (currency, rate_date, rate, source) VALUES ($1, $2, $3, 'ecb')
           ON CONFLICT (currency, rate_date, source) DO UPDATE SET rate = EXCLUDED.rate`,
          [r.currency, r.date, r.rate],
        );
      }

      return rates.length;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Parses `gesmes:Envelope/Cube/Cube[@time]/Cube[@currency,@rate]` (ECB eurofxref format). */
  parseEcbFeed(xml: string): Array<{ currency: string; date: string; rate: number }> {
    const root = parseXml(xml);
    const outer = child(root, 'Cube');
    const out: Array<{ currency: string; date: string; rate: number }> = [];

    for (const day of children(outer, 'Cube')) {
      const date = attributeOf(day, 'time');

      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
        continue;
      }

      for (const entry of children(day, 'Cube')) {
        const currency = attributeOf(entry, 'currency')?.toUpperCase();
        const rate = Number(attributeOf(entry, 'rate'));

        if (currency && /^[A-Z]{3}$/.test(currency) && Number.isFinite(rate) && rate > 0) {
          out.push({ currency, date, rate });
        }
      }
    }

    return out;
  }

  private async hasEcbRates(): Promise<boolean> {
    const [row] = await this.dataSource.query(
      `SELECT EXISTS (SELECT 1 FROM billing_accounting_fx_rates WHERE source = 'ecb') AS present`,
    );

    return Boolean(row?.present);
  }

  private async lookupPerEur(currency: string, date: string, manager?: EntityManager): Promise<FxRate | null> {
    if (currency === 'EUR') {
      return { rate: 1, rateDate: date, source: 'ecb' };
    }

    const repo = (manager ?? this.dataSource.manager).getRepository(AccountingFxRateEntity);
    const candidates = await repo.find({
      where: { currency, rateDate: LessThanOrEqual(date) },
      order: { rateDate: 'DESC' },
      take: 4,
    });
    const latestDate = candidates[0]?.rateDate;

    if (!latestDate || latestDate < addDays(date, -MAX_RATE_AGE_DAYS)) {
      return null;
    }

    const sameDay = candidates.filter((c) => c.rateDate === latestDate);
    const chosen = sameDay.find((c) => c.source === 'manual') ?? sameDay[0];

    return { rate: Number(chosen.rate), rateDate: chosen.rateDate, source: chosen.source };
  }
}
