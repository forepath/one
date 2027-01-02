import { type AccountingCountry } from '@forepath/decabill/backend/util-contributor-host';

import { IT_CEE_TEMPLATE } from './chart-of-accounts.constants';
import { BALANCE_SHEET, PROFIT_AND_LOSS, CASH_BASIS } from './statements.constants';
import { LIPE, ANNUAL, INTRASTAT, OSS } from './vat-returns.constants';

/**
 * Italy: no statutory chart. Customary piano dei conti whose accounts map 1:1 to the schema CEE of the civil code
 * (art. 2424 stato patrimoniale, art. 2425 conto economico). Numbering and labels by Decabill.
 */
export const ITALY: AccountingCountry = {
  profile: {
    country: 'IT',
    name: 'Italia',
    defaultTemplate: 'IT-CEE',
    templates: ['IT-CEE'],
    vatReturns: [LIPE, INTRASTAT, OSS, ANNUAL],
    balanceSheet: BALANCE_SHEET,
    profitAndLoss: PROFIT_AND_LOSS,
    cashBasis: CASH_BASIS,
    exports: ['saft', 'journal_csv', 'trial_balance_csv'],
    prerequisites: [
      {
        env: 'BILLING_ISSUER_TAX_NUMBER',
        label: 'Partita IVA / codice fiscale',
        requiredFor: ['IT-LIPE', 'IT-IVA-ANNUAL'],
      },
    ],
    // 10 years (art. 2220 c.c.); tax assessment terms are shorter (art. 57 DPR 633/1972) but do not shorten it.
    retention: { booksYears: 10, vouchersYears: 10 },
    defaultEinvoiceFormat: 'ubl-en16931',
    complianceNotice:
      'In Italia tutte le fatture (B2B, B2C e transfrontaliere) devono essere trasmesse tramite il Sistema di ' +
      'Interscambio (SdI) in formato FatturaPA. Decabill non implementa SdI/FatturaPA: le fatture emesse da Decabill ' +
      'non sono fatture elettroniche validamente emesse in Italia e vanno ritrasmesse tramite un intermediario SdI.',
    mandatoryChart: false,
  },
  templates: [IT_CEE_TEMPLATE],
};
