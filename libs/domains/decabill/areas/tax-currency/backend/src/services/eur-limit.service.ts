import {
  type EurLimitsApi,
  EXCHANGE_RATES,
  type ExchangeRatesApi,
  PAYMENT_LIMITS,
  type PaymentLimitsApi,
} from '@decabill/tax-currency-api';
import { currencyMinorUnits } from '@forepath/shared/shared/util-currency';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

/** Rates of the current day per currency (rates are global, not tenant-scoped). */
interface CachedRate {
  date: string;
  /** Units of the currency per 1 EUR; null when there is no rate. */
  rate: number | null;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function roundCents(value: number): number {
  const cents = Math.round(Math.abs(value) * 100);

  return (value < 0 ? -cents : cents) / 100;
}

/** Rounds to the currency's minor units (JPY none, KWD three), sign-symmetric. */
function roundMinor(value: number, currency: string): number {
  const factor = 10 ** currencyMinorUnits(currency);
  const units = Math.round(Math.abs(value) * factor);

  return (value < 0 ? -units : units) / factor;
}

/** Upper-case ISO code of a non-EUR currency; null for EUR / no currency. */
function foreign(currency: string | null | undefined): string | null {
  const cur = currency?.trim().toUpperCase();

  return cur && cur !== 'EUR' ? cur : null;
}

/**
 * Fixed limits that are defined in EUR (minimum payable amount, dunning minimum, statutory EUR fees) applied to
 * documents in any currency. Document amounts are converted to EUR at today's rate (ECB / manual, at most 14 days
 * old) for comparisons; EUR fees are converted into the document currency for charging.
 *
 * Missing rate: comparisons fall back to the unconverted amount (logged) so a payment or a dunning step is never
 * blocked because of a missing rate; charging a converted EUR fee returns null (the caller skips the fee).
 */
@Injectable()
export class EurLimitService implements EurLimitsApi<EntityManager> {
  private readonly logger = new Logger(EurLimitService.name);
  private readonly todayRates = new Map<string, CachedRate>();

  constructor(
    @Inject(EXCHANGE_RATES) private readonly fx: ExchangeRatesApi<EntityManager>,
    @Inject(PAYMENT_LIMITS) private readonly limits: PaymentLimitsApi,
  ) {}

  /** `amount` in `currency` expressed in EUR at today's rate; unconverted (with a warning) without a rate. */
  async toEurForComparison(amount: number, currency: string | null | undefined, context?: string): Promise<number> {
    const cur = foreign(currency);

    if (!cur) {
      return Number(amount);
    }

    return this.applyRate(amount, cur, await this.rateToday(cur), context);
  }

  /**
   * Same as {@link toEurForComparison} without awaiting: uses today's cached rate. On a cache miss the rate is
   * loaded in the background and the amount is compared unconverted (for synchronous response mapping; call
   * {@link prime} first in async paths).
   */
  toEurForComparisonSync(amount: number, currency: string | null | undefined, context?: string): number {
    const cur = foreign(currency);

    if (!cur) {
      return Number(amount);
    }

    const cached = this.todayRates.get(cur);

    if (!cached || cached.date !== today()) {
      void this.rateToday(cur).catch(() => undefined);

      return Number(amount);
    }

    return this.applyRate(amount, cur, cached.rate, context);
  }

  /** Loads today's rates of the given currencies into the cache (for {@link toEurForComparisonSync}). */
  async prime(currencies: Iterable<string | null | undefined>): Promise<void> {
    const distinct = new Set([...currencies].map(foreign).filter((c): c is string => c !== null));

    await Promise.all([...distinct].map((cur) => this.rateToday(cur)));
  }

  /** Whether `amount` (document currency) reaches the minimum payable amount (`BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT`, EUR). */
  async meetsMinCheckoutPayment(amount: number, currency: string | null | undefined): Promise<boolean> {
    return (
      (await this.toEurForComparison(amount, currency, 'minimum payable amount')) >= this.limits.minCheckoutPayment()
    );
  }

  meetsMinCheckoutPaymentSync(amount: number, currency: string | null | undefined): boolean {
    return this.toEurForComparisonSync(amount, currency, 'minimum payable amount') >= this.limits.minCheckoutPayment();
  }

  /**
   * The minimum payable amount expressed in the document currency (for messages), rounded up to cents; the EUR
   * value when there is no rate.
   */
  async minCheckoutPaymentIn(currency: string | null | undefined): Promise<number> {
    const min = this.limits.minCheckoutPayment();
    const cur = foreign(currency);

    if (!cur) {
      return min;
    }

    const rate = await this.rateToday(cur);
    // Rounded up to the currency's minor units, so paying the stated minimum always passes the check.
    const factor = 10 ** currencyMinorUnits(cur);

    return rate ? Math.ceil(min * rate * factor - 1e-6) / factor : min;
  }

  /**
   * A EUR amount (e.g. the § 288 (5) BGB flat fee) in `currency` at `date` (YYYY-MM-DD), rounded to cents; null when
   * there is no rate of at most 14 days before the date.
   */
  async eurToCurrency(
    eurAmount: number,
    currency: string | null | undefined,
    date: string,
    manager?: EntityManager,
  ): Promise<number | null> {
    const cur = foreign(currency);

    if (!cur) {
      return roundCents(eurAmount);
    }

    const rate = await this.fx.findRate(cur, date, 'EUR', manager).catch(() => null);

    return rate ? roundMinor(eurAmount * rate.rate, cur) : null;
  }

  private applyRate(amount: number, currency: string, rate: number | null, context?: string): number {
    if (rate === null) {
      this.logger.warn(
        `No ${currency.toUpperCase()} exchange rate for today: ${context ?? 'EUR limit'} compared with the unconverted amount`,
      );

      return Number(amount);
    }

    return roundCents(Number(amount) / rate);
  }

  private async rateToday(currency: string): Promise<number | null> {
    const cur = currency.trim().toUpperCase();
    const date = today();
    const cached = this.todayRates.get(cur);

    if (cached && cached.date === date && cached.rate !== null) {
      return cached.rate;
    }

    const found = await this.fx.findRate(cur, date, 'EUR').catch(() => null);
    const rate = found ? found.rate : null;

    this.todayRates.set(cur, { date, rate });

    return rate;
  }
}
