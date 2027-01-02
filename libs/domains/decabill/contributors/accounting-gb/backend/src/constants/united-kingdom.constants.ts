import { type AccountingCountry } from '@forepath/decabill/backend/util-contributor-host';

import { GB_FRS_TEMPLATE } from './chart-of-accounts.constants';
import { BALANCE_SHEET, PROFIT_AND_LOSS, CASH_BASIS } from './statements.constants';
import { VAT100 } from './vat-returns.constants';

/**
 * United Kingdom: no statutory chart of accounts. Curated chart in the customary (Sage-style) UK nominal-code ranges
 * (0xxx fixed assets, 1xxx current assets, 2xxx liabilities and VAT control accounts, 3xxx capital, 4xxx sales,
 * 5xxx direct costs, 7xxx–8xxx overheads, 99xx suspense / technical), oriented on the Companies Act 2006 formats
 * (SI 2008/409 small companies regulations, Schedule 1 format 1) as used by FRS 102 Section 1A / FRS 105.
 */
export const UNITED_KINGDOM: AccountingCountry = {
  profile: {
    country: 'GB',
    name: 'United Kingdom',
    defaultTemplate: 'GB-FRS',
    templates: ['GB-FRS'],
    vatReturns: [VAT100],
    balanceSheet: BALANCE_SHEET,
    profitAndLoss: PROFIT_AND_LOSS,
    cashBasis: CASH_BASIS,
    exports: ['journal_csv', 'trial_balance_csv'],
    prerequisites: [{ env: 'BILLING_ISSUER_TAX_NUMBER', label: 'VAT registration number', requiredFor: ['UK-VAT100'] }],
    // VAT records 6 years (VAT Notice 700/21); companies must keep accounting records 3 (private) / 6 (public) years
    // (Companies Act 2006 s. 388), corporation-tax records 6 years — 6 years covers all.
    retention: { booksYears: 6, vouchersYears: 6 },
    defaultEinvoiceFormat: 'ubl-en16931',
    complianceNotice:
      'VAT returns must be submitted with MTD-compatible software through the HMRC API. Decabill computes the VAT100 ' +
      'boxes but does not submit them; use bridging software or an accountant.',
    mandatoryChart: false,
  },
  templates: [GB_FRS_TEMPLATE],
};
