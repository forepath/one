import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Injectable, LOCALE_ID, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { ENVIRONMENT, type BaseEnvironment } from '@forepath/shared/frontend/util-configuration';
import { currencyMinorUnits, isKnownCurrency } from '@forepath/shared/shared/util-currency';

import { formatLandingPrice, type LandingPriceOptions } from './landing-price';

/** Visitor's price currency on every landing page (ISO 4217 code). */
export const LANDING_CURRENCY_STORAGE_KEY = 'landing-currency';

/** Keys of the former per-product choices; read once when no shared choice is stored and moved to the shared key. */
export const LEGACY_LANDING_CURRENCY_STORAGE_KEYS: readonly string[] = Object.freeze([
  'decabill-landing-currency',
  'agenstra-landing-currency',
]);

/** URL query parameter that picks the price currency (`?currency=USD`); wins over the stored choice. */
export const LANDING_CURRENCY_QUERY_PARAM = 'currency';

/** Currency of the fixed prices in the page copy. */
export const LANDING_BASE_CURRENCY = 'EUR';

/** Public exchange rates of the billing API, relative to `landing.urls.restApi`. */
export const LANDING_EXCHANGE_RATES_PATH = 'public/exchange-rates';

/** One rate: units of `currency` per 1 EUR. */
export interface LandingExchangeRate {
  currency: string;
  rate: number;
  rateDate: string;
}

/** `GET /public/exchange-rates`. */
export interface LandingExchangeRates {
  base: string;
  defaultCurrency: string;
  rates: LandingExchangeRate[];
}

/** Upper-cased known ISO 4217 code, or `null`. */
export function parseLandingCurrency(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }

  const code = value.trim().toUpperCase();

  return isKnownCurrency(code) ? code : null;
}

/** `amount` rounded to the minor units of `currency` (JPY 0, EUR 2, KWD 3). */
export function roundToMinorUnits(amount: number, currency: string): number {
  const factor = 10 ** currencyMinorUnits(currency);

  return Math.round((amount + Number.EPSILON) * factor) / factor;
}

/**
 * The price currency of the landing pages.
 *
 * - `selected`: the visitor's choice (`null` = none). A valid `?currency=` in the URL wins and is remembered;
 *   otherwise the choice stored in the browser (`landing-currency`, the former per-product keys as fallback) applies.
 *   On the server there is never a choice, so prerendered pages show EUR.
 * - `currency`: the active currency: the choice, else the API's default currency, else EUR.
 * - `rates` / `options`: the current exchange rates (browser only, loaded by {@link loadRates}); EUR always.
 * - `convert`: a fixed EUR amount of the copy in the active currency, `null` without a rate; `format`: its price text.
 *
 * Live catalog prices are requested with `selected` (no choice: the API answers in its default currency).
 */
@Injectable({ providedIn: 'root' })
export class LandingCurrencyService {
  private readonly document = inject(DOCUMENT);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly locale = inject(LOCALE_ID);
  private readonly http = inject(HttpClient, { optional: true });
  private readonly environment = inject<BaseEnvironment & { landing?: { urls?: { restApi?: string } } }>(ENVIRONMENT, {
    optional: true,
  });

  private ratesRequested = false;

  /** Visitor's choice; `null` = none (the default currency applies). */
  readonly selected = signal<string | null>(this.initialCurrency());

  /** Default currency of the API (`BILLING_DEFAULT_CURRENCY`); EUR until the rates are loaded. */
  readonly defaultCurrency = signal<string>(LANDING_BASE_CURRENCY);

  /** Units per 1 EUR by currency code; EUR only until the rates are loaded (and on the server). */
  readonly rates = signal<ReadonlyMap<string, number>>(new Map([[LANDING_BASE_CURRENCY, 1]]));

  /** Active currency of every price on the page. */
  readonly currency = computed(() => this.selected() ?? this.defaultCurrency());

  /** Currencies offered by the header switch: EUR, every currency with a rate, and the active one. */
  readonly options = computed(() => {
    const codes = new Set<string>([LANDING_BASE_CURRENCY, ...this.rates().keys()]);

    codes.add(this.currency());

    return [LANDING_BASE_CURRENCY, ...[...codes].filter((code) => code !== LANDING_BASE_CURRENCY).sort()];
  });

  /** Units of the active currency per 1 EUR; `null` when there is no rate. */
  readonly rate = computed(() => this.rates().get(this.currency()) ?? null);

  /** Choose a price currency (persisted in the browser); `null` returns to the default currency. */
  select(currency: string | null): void {
    const code = currency === null ? null : parseLandingCurrency(currency);

    this.selected.set(code);
    this.persist(code);
  }

  /**
   * A fixed EUR amount in the active currency, rounded to its minor units; `null` when the active currency has no
   * rate (the caller shows the EUR amount instead).
   */
  convert(eurAmount: number): number | null {
    const rate = this.rate();

    if (rate === null || !Number.isFinite(eurAmount)) {
      return null;
    }

    return roundToMinorUnits(eurAmount * rate, this.currency());
  }

  /**
   * A fixed EUR amount as price text in the active currency and the page locale; the EUR amount when the active
   * currency has no rate (never an invented figure). Reads signals: call it in templates or computeds.
   */
  format(eurAmount: number, options?: LandingPriceOptions): string {
    const converted = this.convert(eurAmount);
    const locale = options?.locale ?? this.locale;

    return converted === null
      ? formatLandingPrice(eurAmount, LANDING_BASE_CURRENCY, locale, options)
      : formatLandingPrice(converted, this.currency(), locale, options);
  }

  /** Loads the exchange rates once (browser only; without a billing API the pages stay in EUR). */
  loadRates(): void {
    const apiUrl = this.environment?.landing?.urls?.restApi?.trim();

    if (this.ratesRequested || !this.isBrowser || !this.http || !apiUrl) {
      return;
    }

    this.ratesRequested = true;
    this.http.get<LandingExchangeRates>(`${apiUrl.replace(/\/+$/, '')}/${LANDING_EXCHANGE_RATES_PATH}`).subscribe({
      next: (response) => this.applyRates(response),
      error: () => {
        // Rates are optional: the fixed prices stay in EUR.
      },
    });
  }

  private applyRates(response: LandingExchangeRates | null | undefined): void {
    const rates = new Map<string, number>([[LANDING_BASE_CURRENCY, 1]]);

    for (const entry of response?.rates ?? []) {
      const code = parseLandingCurrency(entry?.currency);

      if (code && typeof entry.rate === 'number' && Number.isFinite(entry.rate) && entry.rate > 0) {
        rates.set(code, code === LANDING_BASE_CURRENCY ? 1 : entry.rate);
      }
    }

    this.rates.set(rates);
    this.defaultCurrency.set(parseLandingCurrency(response?.defaultCurrency) ?? LANDING_BASE_CURRENCY);
  }

  private initialCurrency(): string | null {
    const view = this.document.defaultView;

    if (!this.isBrowser || !view) {
      return null;
    }

    const fromUrl = parseLandingCurrency(
      new URLSearchParams(view.location?.search ?? '').get(LANDING_CURRENCY_QUERY_PARAM),
    );

    if (fromUrl) {
      this.persist(fromUrl);

      return fromUrl;
    }

    try {
      const storage = view.localStorage;
      const stored = parseLandingCurrency(storage.getItem(LANDING_CURRENCY_STORAGE_KEY));

      if (stored) {
        return stored;
      }

      for (const key of LEGACY_LANDING_CURRENCY_STORAGE_KEYS) {
        const legacy = parseLandingCurrency(storage.getItem(key));

        if (legacy) {
          storage.setItem(LANDING_CURRENCY_STORAGE_KEY, legacy);
          LEGACY_LANDING_CURRENCY_STORAGE_KEYS.forEach((oldKey) => storage.removeItem(oldKey));

          return legacy;
        }
      }
    } catch {
      // Storage can be unavailable (private mode, blocked site data).
    }

    return null;
  }

  private persist(code: string | null): void {
    if (!this.isBrowser) {
      return;
    }

    try {
      const storage = this.document.defaultView?.localStorage;

      if (code) {
        storage?.setItem(LANDING_CURRENCY_STORAGE_KEY, code);
      } else {
        storage?.removeItem(LANDING_CURRENCY_STORAGE_KEY);
      }

      LEGACY_LANDING_CURRENCY_STORAGE_KEYS.forEach((key) => storage?.removeItem(key));
    } catch {
      // Storage can be unavailable (private mode, blocked site data); the choice then lasts for this page.
    }
  }
}
