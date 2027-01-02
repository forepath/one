import { type AccountingCountry } from '@forepath/decabill/backend/util-contributor-host';

import { BE_PCMN_TEMPLATE } from './chart-of-accounts.constants';
import { BALANCE_SHEET, PROFIT_AND_LOSS } from './statements.constants';
import { PERIODIC, LISTING, OSS } from './vat-returns.constants';

/**
 * Belgium: curated subset of the Plan comptable minimum normalisé (PCMN / MAR, mandatory; AR 21 October 2018 and
 * CSA implementing rules). 6-digit sub-accounts are customary; labels in French by Decabill.
 */
export const BELGIUM: AccountingCountry = {
  profile: {
    country: 'BE',
    name: 'Belgique / België',
    defaultTemplate: 'BE-PCMN',
    templates: ['BE-PCMN'],
    vatReturns: [PERIODIC, LISTING, OSS],
    balanceSheet: BALANCE_SHEET,
    profitAndLoss: PROFIT_AND_LOSS,
    exports: ['saft', 'journal_csv', 'trial_balance_csv'],
    prerequisites: [
      {
        env: 'BILLING_ISSUER_TAX_NUMBER',
        label: 'Numéro d’entreprise / TVA (BE0…)',
        requiredFor: ['BE-TVA', 'BE-LISTING-IC'],
      },
    ],
    // CDE art. III.88: 7 years for accounting books; tax law (incl. art. 60 Code TVA) 10 years since 2023 (loi du
    // 30 novembre 2022) – the longer period applies in practice.
    retention: { booksYears: 10, vouchersYears: 10 },
    defaultEinvoiceFormat: 'peppol-bis-3',
    complianceNotice:
      'Facturation électronique B2B structurée via le réseau Peppol obligatoire depuis le 1er janvier 2026. Decabill ' +
      'génère des fichiers Peppol BIS mais ne les transmet pas via le réseau Peppol (pas de point d’accès) ; ' +
      'l’e-reporting prévu à partir de 2028 n’est pas implémenté. La liste annuelle des clients assujettis ' +
      '(31 mars) doit être déposée séparément.',
    mandatoryChart: true,
  },
  templates: [BE_PCMN_TEMPLATE],
};
