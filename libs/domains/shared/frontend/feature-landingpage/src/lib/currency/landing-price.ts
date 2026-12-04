import { currencyMinorUnits } from '@forepath/shared/shared/util-currency';

/** Options of the `landingPrice` pipe and {@link formatLandingPrice}. */
export interface LandingPriceOptions {
  /**
   * Fraction digits as written in the EUR copy (`€499` = 0, `€30.54` = 2). Default: the minor units of the currency.
   * Never more than the minor units of the shown currency (JPY shows none).
   */
  decimals?: number;
  /**
   * Locale of the number format instead of the page locale; for English-only mock screens (`'en'`), so they keep
   * `€1,240.00` on every page language.
   */
  locale?: string;
}

/**
 * Prices in copy that is not translated (English mock screens, untranslated rate tables): the `en` number format on
 * every page language, so EUR keeps the former `€1,240.00` text in the German build too.
 */
export const LANDING_PRICE_EN: Readonly<LandingPriceOptions> = Object.freeze({ locale: 'en' });

const formatters = new Map<string, Intl.NumberFormat>();

function formatter(locale: string, currency: string, digits: number): Intl.NumberFormat {
  const key = `${locale}|${currency}|${digits}`;
  let format = formatters.get(key);

  if (!format) {
    format = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    formatters.set(key, format);
  }

  return format;
}

/** Price text in the page locale (`€499`, `499 €`, `$538.92`, `¥80,000`). */
export function formatLandingPrice(
  amount: number,
  currency: string,
  locale: string,
  options: LandingPriceOptions = {},
): string {
  const minorUnits = currencyMinorUnits(currency);
  const digits = Math.max(0, Math.min(options.decimals ?? minorUnits, minorUnits));

  try {
    return formatter(locale, currency, digits).format(amount);
  } catch {
    // Unknown locale data: the default locale still formats the currency.
    return formatter('en', currency, digits).format(amount);
  }
}
