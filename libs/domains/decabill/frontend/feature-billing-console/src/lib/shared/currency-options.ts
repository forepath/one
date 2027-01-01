import { billingLocale } from '@forepath/decabill/frontend/ui-billing-format';
import { KNOWN_CURRENCY_CODES, normalizeCurrency } from '@forepath/shared/shared/util-currency';

export interface CurrencyOption {
  code: string;
  name: string;
  /** Field text and option text: `USD US Dollar`. */
  label: string;
}

const optionsByLocale = new Map<string, readonly CurrencyOption[]>();

/** Localized name of a currency (`US Dollar` / `US-Dollar`); the code when Intl does not know it. */
export function currencyDisplayName(code: string, locale = billingLocale()): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'currency' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** The known ISO 4217 currencies with localized names, sorted by code (cached per locale). */
export function knownCurrencyOptions(locale = billingLocale()): readonly CurrencyOption[] {
  let options = optionsByLocale.get(locale);

  if (!options) {
    options = KNOWN_CURRENCY_CODES.map((code) => {
      const name = currencyDisplayName(code, locale);

      return { code, name, label: name === code ? code : `${code} ${name}` };
    });
    optionsByLocale.set(locale, options);
  }

  return options;
}

/** `USD US Dollar` for a known code; other codes as they are (upper-case). */
export function currencyOptionLabel(code: string, locale = billingLocale()): string {
  const normalized = normalizeCurrency(code, '');

  return knownCurrencyOptions(locale).find((option) => option.code === normalized)?.label ?? normalized;
}
