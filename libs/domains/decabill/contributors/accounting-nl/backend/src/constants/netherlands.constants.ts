import { type AccountingCountry } from '@forepath/decabill/backend/util-contributor-host';

import { NL_RGS_TEMPLATE } from './chart-of-accounts.constants';
import { BALANCE_SHEET, PROFIT_AND_LOSS } from './statements.constants';
import { OB, ICP, OSS } from './vat-returns.constants';

/**
 * Netherlands: no statutory chart. Curated chart with customary Dutch (decimal-system) numbering — 0 vaste activa /
 * eigen vermogen, 1 financiële rekeningen en btw, 2 tussenrekeningen, 3 voorraden, 4 kosten, 7 kostprijs, 8 omzet,
 * 9 technische rekeningen — plus level-3 Referentie Grootboekschema (RGS) reference codes in `externalCodes.rgs`
 * for mapping to SBR / XAF consumers. The account numbers are not RGS numbers.
 */
export const NETHERLANDS: AccountingCountry = {
  profile: {
    country: 'NL',
    name: 'Nederland',
    defaultTemplate: 'NL-RGS',
    templates: ['NL-RGS'],
    vatReturns: [OB, ICP, OSS],
    balanceSheet: BALANCE_SHEET,
    profitAndLoss: PROFIT_AND_LOSS,
    exports: ['xaf', 'journal_csv', 'trial_balance_csv'],
    prerequisites: [
      {
        env: 'BILLING_ISSUER_TAX_NUMBER',
        label: 'Btw-identificatienummer (btw-id) / omzetbelastingnummer',
        requiredFor: ['NL-OB', 'NL-ICP'],
      },
    ],
    // 7 years (art. 52 lid 4 AWR, art. 2:10 lid 3 BW); 10 years for immovable-property data is not relevant here.
    retention: { booksYears: 7, vouchersYears: 7 },
    defaultEinvoiceFormat: 'peppol-bis-3',
    mandatoryChart: false,
  },
  templates: [NL_RGS_TEMPLATE],
};
