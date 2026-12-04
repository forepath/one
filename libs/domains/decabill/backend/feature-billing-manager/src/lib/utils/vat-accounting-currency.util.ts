/**
 * Euro area (2026, incl. Bulgaria since 2026-01-01) plus countries using the euro as their currency.
 * VAT is accounted for in EUR there.
 */
const EUR_VAT_COUNTRIES = new Set([
  'AT',
  'BE',
  'BG',
  'CY',
  'DE',
  'EE',
  'EL',
  'ES',
  'FI',
  'FR',
  'GR',
  'HR',
  'IE',
  'IT',
  'LT',
  'LU',
  'LV',
  'MT',
  'NL',
  'PT',
  'SI',
  'SK',
  'AD',
  'MC',
  'ME',
  'SM',
  'VA',
]);
/** Countries whose VAT is accounted for in a national currency other than EUR (EU members outside the euro, EEA, CH, GB). */
const NATIONAL_VAT_CURRENCIES: Record<string, string> = {
  CZ: 'CZK',
  DK: 'DKK',
  HU: 'HUF',
  PL: 'PLN',
  RO: 'RON',
  SE: 'SEK',
  NO: 'NOK',
  IS: 'ISK',
  CH: 'CHF',
  LI: 'CHF',
  GB: 'GBP',
};

/**
 * VAT accounting currency of an issuer country (ISO 3166-1 alpha-2): EUR for euro countries, the national currency
 * for the countries above, `null` when unknown (then no VAT accounting currency is declared on e-invoices).
 */
export function vatAccountingCurrency(country: string | null | undefined): string | null {
  const code = country?.trim().toUpperCase() ?? '';

  if (EUR_VAT_COUNTRIES.has(code)) {
    return 'EUR';
  }

  return NATIONAL_VAT_CURRENCIES[code] ?? null;
}
