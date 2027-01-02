import { type AccountingCountry } from '@forepath/decabill/backend/util-contributor-host';

import { CH_KMU_TEMPLATE } from './chart-of-accounts.constants';
import { BALANCE_SHEET, PROFIT_AND_LOSS } from './statements.constants';
import { MWST, FINAL } from './vat-returns.constants';

/**
 * Switzerland: minimal own-labelled chart using the customary SME numbering (classes 1 Aktiven, 2 Passiven,
 * 3 Betriebsertrag, 4 Material/Waren/DL, 5 Personal, 6 übriger Betriebsaufwand, 7 Nebenbetriebe, 8 betriebsfremd/
 * ausserordentlich, 9 Abschluss). Not a copy of the copyrighted KMU-Kontenrahmen.
 */
export const SWITZERLAND: AccountingCountry = {
  profile: {
    country: 'CH',
    name: 'Schweiz / Suisse / Svizzera',
    defaultTemplate: 'CH-KMU',
    templates: ['CH-KMU'],
    vatReturns: [MWST, FINAL],
    balanceSheet: BALANCE_SHEET,
    profitAndLoss: PROFIT_AND_LOSS,
    exports: ['journal_csv', 'trial_balance_csv'],
    prerequisites: [
      {
        env: 'BILLING_ISSUER_TAX_NUMBER',
        label: 'UID / MWST-Nummer (CHE-… MWST)',
        requiredFor: ['CH-MWST', 'CH-MWST-FINAL'],
      },
    ],
    retention: { booksYears: 10, vouchersYears: 10 },
    defaultEinvoiceFormat: 'factur-x-en16931',
    mandatoryChart: false,
  },
  templates: [CH_KMU_TEMPLATE],
};
