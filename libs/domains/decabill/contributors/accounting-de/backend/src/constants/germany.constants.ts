import { type AccountingCountry } from '@forepath/decabill/backend/util-contributor-host';

import { buildSkrTemplate } from '../utils/skr-template.utils';

import { BALANCE_SHEET, PROFIT_AND_LOSS, CASH_BASIS } from './statements.constants';
import { USTVA, USTVA_ANNUAL, ZM, OSS } from './vat-returns.constants';

/**
 * Germany: DATEV SKR 03 (process structure) and SKR 04 (statement structure) curated templates — the accounts
 * Decabill posts to plus the structural accounts for statements. Numbers follow the DATEV standard charts; labels
 * are Decabill's own. Admins can edit everything and import the full chart (DATEV Kontenbeschriftungen / CSV).
 */
export const GERMANY: AccountingCountry = {
  profile: {
    country: 'DE',
    name: 'Deutschland',
    defaultTemplate: 'DE-SKR03',
    templates: ['DE-SKR03', 'DE-SKR04'],
    vatReturns: [USTVA, ZM, OSS, USTVA_ANNUAL],
    balanceSheet: BALANCE_SHEET,
    profitAndLoss: PROFIT_AND_LOSS,
    cashBasis: CASH_BASIS,
    exports: ['datev', 'gdpdu', 'saft', 'journal_csv', 'trial_balance_csv'],
    prerequisites: [
      { env: 'BILLING_ISSUER_TAX_NUMBER', label: 'Steuernummer', requiredFor: ['DE-USTVA', 'DE-UST-ANNUAL'] },
      { env: 'BILLING_DATEV_CONSULTANT_NUMBER', label: 'DATEV Beraternummer', requiredFor: ['datev'] },
      { env: 'BILLING_DATEV_CLIENT_NUMBER', label: 'DATEV Mandantennummer', requiredFor: ['datev'] },
    ],
    retention: { booksYears: 10, vouchersYears: 8 },
    defaultEinvoiceFormat: 'factur-x-en16931',
    mandatoryChart: false,
  },
  templates: [buildSkrTemplate('SKR03'), buildSkrTemplate('SKR04')],
};
