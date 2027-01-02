/**
 * Euro area (2026, incl. Bulgaria since 2026-01-01) plus countries using the euro as their currency.
 * VAT is accounted for in EUR there.
 */
export const EUR_VAT_COUNTRIES: ReadonlySet<string> = new Set([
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
export const NATIONAL_VAT_CURRENCIES: Readonly<Record<string, string>> = {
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
