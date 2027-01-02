import { type AccountingCountry } from '@forepath/decabill/backend/util-contributor-host';

import { AT_EKR_TEMPLATE } from './chart-of-accounts.constants';
import { BALANCE_SHEET, PROFIT_AND_LOSS, CASH_BASIS } from './statements.constants';
import { UVA, U1, ZM, OSS } from './vat-returns.constants';

/**
 * Austria: curated subset following the Einheitskontenrahmen (EKR / ÖKR, customary, not mandatory). Class and group
 * structure per EKR (0 Anlagen, 1 Vorräte, 2 Forderungen/Geld, 3 Verbindlichkeiten, 4 Erträge, 5 Material,
 * 6 Personal, 7 sonstiger Aufwand, 8 Finanzerfolg, 9 Eigenkapital/Abschluss). Labels by Decabill.
 */
export const AUSTRIA: AccountingCountry = {
  profile: {
    country: 'AT',
    name: 'Österreich',
    defaultTemplate: 'AT-EKR',
    templates: ['AT-EKR'],
    vatReturns: [UVA, ZM, OSS, U1],
    balanceSheet: BALANCE_SHEET,
    profitAndLoss: PROFIT_AND_LOSS,
    cashBasis: CASH_BASIS,
    exports: ['saft', 'journal_csv', 'trial_balance_csv'],
    prerequisites: [{ env: 'BILLING_ISSUER_TAX_NUMBER', label: 'Steuernummer', requiredFor: ['AT-UVA', 'AT-U1'] }],
    retention: { booksYears: 7, vouchersYears: 7 },
    defaultEinvoiceFormat: 'ubl-en16931',
    mandatoryChart: false,
  },
  templates: [AT_EKR_TEMPLATE],
};
