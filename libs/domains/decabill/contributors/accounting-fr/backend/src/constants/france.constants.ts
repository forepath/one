import { type AccountingCountry } from '@forepath/decabill/backend/util-contributor-host';

import { FR_PCG_TEMPLATE } from './chart-of-accounts.constants';
import { BALANCE_SHEET, PROFIT_AND_LOSS, CASH_BASIS } from './statements.constants';
import { CA3, CA12, DES, OSS } from './vat-returns.constants';

/**
 * France: curated subset of the Plan comptable général (PCG, règlement ANC 2014-03 as amended by ANC 2022-06,
 * applicable from 2025). The PCG is mandatory; 6-digit sub-accounts are customary (FEC exports use them as-is).
 */
export const FRANCE: AccountingCountry = {
  profile: {
    country: 'FR',
    name: 'France',
    defaultTemplate: 'FR-PCG',
    templates: ['FR-PCG'],
    vatReturns: [CA3, DES, OSS, CA12],
    balanceSheet: BALANCE_SHEET,
    profitAndLoss: PROFIT_AND_LOSS,
    cashBasis: CASH_BASIS,
    exports: ['fec', 'journal_csv', 'trial_balance_csv'],
    prerequisites: [
      { env: 'BILLING_ISSUER_SIREN', label: 'SIREN (nom du fichier FEC SIRENFECAAAAMMJJ)', requiredFor: ['fec'] },
      { env: 'BILLING_ISSUER_TAX_NUMBER', label: 'Numéro de TVA intracommunautaire (optionnel)', requiredFor: [] },
    ],
    // Books and vouchers 10 years (art. L123-22 Code de commerce); the tax right of inspection covers 6 years (art.
    // L102 B LPF), so the longer commercial period applies.
    retention: { booksYears: 10, vouchersYears: 10 },
    defaultEinvoiceFormat: 'factur-x-en16931',
    complianceNotice:
      'Réforme de la facturation électronique : réception obligatoire via une plateforme agréée (PA) pour toutes les ' +
      'entreprises depuis le 1er septembre 2026, émission et e-reporting obligatoires depuis septembre 2026 (grandes ' +
      'entreprises et ETI) puis à partir de septembre 2027 (PME et micro-entreprises). Decabill génère des fichiers ' +
      "Factur-X mais n'est pas raccordé à une plateforme agréée : l'émission, la réception et l'e-reporting doivent " +
      "passer par une PA. L'obligation de logiciel de caisse certifié (art. 286 I 3° bis CGI, NF525) ne vise que les " +
      'encaissements auprès de particuliers enregistrés par un système de caisse ; Decabill ' +
      "n'est pas un logiciel de caisse.",
    mandatoryChart: true,
  },
  templates: [FR_PCG_TEMPLATE],
};
