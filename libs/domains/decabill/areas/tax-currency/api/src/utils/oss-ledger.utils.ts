import { TaxMode } from '../constants/tax-mode.constants';

import { isEuMemberState } from './vat-country.utils';

/**
 * Whether an issued invoice counted toward the cross-border sales to consumers. The same rule as
 * `countsTowardOssLedger` of {@link TaxContextApi}, for the values stored with the invoice.
 */
export function invoiceCountsTowardOssLedger(invoice: {
  taxMode?: TaxMode | string | null;
  buyerCountry?: string | null;
  issuerCountry?: string | null;
  issuerIsInEu?: boolean | null;
}): boolean {
  const buyer = invoice.buyerCountry?.toUpperCase();
  const issuer = invoice.issuerCountry?.toUpperCase();

  return (
    Boolean(invoice.issuerIsInEu) &&
    Boolean(buyer) &&
    buyer !== issuer &&
    isEuMemberState(buyer) &&
    (invoice.taxMode === TaxMode.EU_B2C_OSS || invoice.taxMode === TaxMode.DOMESTIC_VAT)
  );
}
