import { type AccountingCountry } from '@forepath/decabill/backend/util-contributor-host';

import { LU_PCN_TEMPLATE } from './chart-of-accounts.constants';
import { BALANCE_SHEET, PROFIT_AND_LOSS } from './statements.constants';
import { PERIODIC, ANNUAL, ESL, OSS } from './vat-returns.constants';

/**
 * Luxembourg: curated subset of the Plan comptable normalisé (PCN 2020, règlement grand-ducal du 12 septembre 2019,
 * financial years from 1 January 2020). Account numbers keep the PCN's variable length; where the PCN's lowest
 * (imputable) level is split further by VAT rate, Decabill adds one digit below the PCN account. Labels in French.
 */
export const LUXEMBOURG: AccountingCountry = {
  profile: {
    country: 'LU',
    name: 'Luxembourg',
    defaultTemplate: 'LU-PCN',
    templates: ['LU-PCN'],
    vatReturns: [PERIODIC, ESL, OSS, ANNUAL],
    balanceSheet: BALANCE_SHEET,
    profitAndLoss: PROFIT_AND_LOSS,
    exports: ['saft', 'journal_csv', 'trial_balance_csv'],
    prerequisites: [
      {
        env: 'BILLING_ISSUER_TAX_NUMBER',
        label: 'Matricule / numéro d’identification TVA',
        requiredFor: ['LU-TVA', 'LU-TVA-ANNUAL', 'saft'],
      },
    ],
    retention: { booksYears: 10, vouchersYears: 10 },
    defaultEinvoiceFormat: 'peppol-bis-3',
    mandatoryChart: true,
  },
  templates: [LU_PCN_TEMPLATE],
};
