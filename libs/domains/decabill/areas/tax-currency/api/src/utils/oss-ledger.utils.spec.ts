import { TaxMode } from '../constants/tax-mode.constants';

import { invoiceCountsTowardOssLedger } from './oss-ledger.utils';

describe('invoiceCountsTowardOssLedger', () => {
  const sale = { taxMode: TaxMode.EU_B2C_OSS, buyerCountry: 'fr', issuerCountry: 'DE', issuerIsInEu: true };

  it.each([
    ['a sale to a consumer in another member state', {}, true],
    ['such a sale below the threshold', { taxMode: TaxMode.DOMESTIC_VAT }, true],
    ['a sale to a business', { taxMode: TaxMode.EU_REVERSE_CHARGE }, false],
    ['a sale at home', { buyerCountry: 'DE' }, false],
    ['a sale outside the EU', { buyerCountry: 'CH' }, false],
    ['a sale without a country', { buyerCountry: null }, false],
    ['an issuer outside the EU', { issuerIsInEu: false }, false],
  ])('%s: %s', (_case, change, expected) => {
    expect(invoiceCountsTowardOssLedger({ ...sale, ...change })).toBe(expected);
  });
});
