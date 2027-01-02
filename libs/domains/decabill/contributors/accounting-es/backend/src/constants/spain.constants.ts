import { type AccountingCountry } from '@forepath/decabill/backend/util-contributor-host';

import { ES_PGC_TEMPLATE } from './chart-of-accounts.constants';
import { BALANCE_SHEET, PROFIT_AND_LOSS, CASH_BASIS } from './statements.constants';
import { M303, M390, M349, M369 } from './vat-returns.constants';

/**
 * Spain: curated subset of the Plan General de Contabilidad (PGC, RD 1514/2007) and PGC PYMES (RD 1515/2007).
 * Parts 1–3 (marco conceptual, normas de registro y valoración, cuentas anuales) are binding; the numbering and
 * names of the cuadro de cuentas (part 4) are not (art. 3.1 RD 1515/2007, art. 2 RD 1514/2007), but the PGC
 * numbering is universal practice. 6-digit sub-accounts by Decabill.
 */
export const SPAIN: AccountingCountry = {
  profile: {
    country: 'ES',
    name: 'España',
    defaultTemplate: 'ES-PGC',
    templates: ['ES-PGC'],
    vatReturns: [M303, M349, M369, M390],
    balanceSheet: BALANCE_SHEET,
    profitAndLoss: PROFIT_AND_LOSS,
    cashBasis: CASH_BASIS,
    exports: ['saft', 'journal_csv', 'trial_balance_csv'],
    prerequisites: [{ env: 'BILLING_ISSUER_TAX_NUMBER', label: 'NIF', requiredFor: ['ES-303', 'ES-390', 'ES-349'] }],
    // 6 years (art. 30 Código de Comercio); the tax limitation period is 4 years (art. 66 LGT).
    retention: { booksYears: 6, vouchersYears: 6 },
    defaultEinvoiceFormat: 'ubl-en16931',
    complianceNotice:
      'No implementado: Suministro Inmediato de Información (SII, obligatorio para grandes empresas, REDEME y grupos ' +
      'de IVA), sistemas informáticos de facturación certificados VERI*FACTU (RD 1007/2023; obligatorio desde 2027), ' +
      'TicketBAI / Batuz en el País Vasco y la futura factura electrónica B2B obligatoria (Ley Crea y Crece). ' +
      'Decabill no es un SIF certificado.',
    // Numbering and names of the PGC accounts are not binding (art. 3.1 RD 1515/2007, art. 2 RD 1514/2007).
    mandatoryChart: false,
  },
  templates: [ES_PGC_TEMPLATE],
};
