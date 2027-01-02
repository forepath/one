import { EUR_VAT_COUNTRIES, NATIONAL_VAT_CURRENCIES } from '../constants/vat-accounting-currency.constants';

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
