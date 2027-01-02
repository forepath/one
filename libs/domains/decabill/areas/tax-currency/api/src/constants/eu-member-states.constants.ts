/**
 * EU member state codes used for VAT / place-of-supply.
 * Greece uses VAT code EL (ISO 3166-1 alpha-2 GR is accepted as an alias).
 */
export const EU_MEMBER_STATE_CODES = [
  'AT',
  'BE',
  'BG',
  'CY',
  'CZ',
  'DE',
  'DK',
  'EE',
  'EL',
  'ES',
  'FI',
  'FR',
  'HR',
  'HU',
  'IE',
  'IT',
  'LT',
  'LU',
  'LV',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SE',
  'SI',
  'SK',
] as const;

export type EuMemberStateCode = (typeof EU_MEMBER_STATE_CODES)[number];
