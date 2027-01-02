import {
  AccountingAccountRole as R,
  AccountingAccountType as T,
  buildAccounts,
  CanonicalTaxCode as C,
  type ChartTemplate,
  type ChartTemplateTaxCode,
  TaxCodeKind as K,
  type TemplateRow,
} from '@forepath/decabill/backend/util-contributor-host';

const u = undefined;
/** Custom template codes. */
const OUT_ICL = 'OUT_ICL';
const OUT_INTERMEDIATE = 'OUT_INT';
const ROWS: TemplateRow[] = [
  // Classe 2 – Actifs immobilisés
  ['21213', 'Licences informatiques (acquises à titre onéreux)', T.ASSET, 'BS.C.I'],
  ['2235', 'Matériel informatique', T.ASSET, 'BS.C.II', R.FIXED_ASSETS],
  ['22351', 'Matériel informatique de faible valeur', T.ASSET, 'BS.C.II', R.LOW_VALUE_ASSETS],
  ['2238', 'Autres installations (pas de pool fiscal)', T.ASSET, 'BS.C.II', R.ASSET_POOL],
  // Classe 3 – Stocks
  ['361', 'Stocks de marchandises', T.ASSET, 'BS.D.I', R.INVENTORY],
  // Classe 4 – Créances et dettes
  ['4011', 'Clients', T.ASSET, 'BS.D.II.1', R.RECEIVABLES],
  ['4216111', 'TVA en amont – taux normal (sous-compte de 421611)', T.ASSET, 'BS.D.II.4', R.VAT_INPUT_STANDARD],
  ['4216112', 'TVA en amont – taux réduits (sous-compte de 421611)', T.ASSET, 'BS.D.II.4', R.VAT_INPUT_REDUCED],
  [
    '4216113',
    'TVA en amont – autoliquidation (sous-compte de 421611)',
    T.ASSET,
    'BS.D.II.4',
    R.VAT_INPUT_REVERSE_CHARGE,
  ],
  ['421613', 'TVA acomptes versés', T.ASSET, 'BS.D.II.4', R.VAT_PREPAYMENTS],
  ['484', 'Comptes transitoires ou d’attente – Actif', T.ASSET, 'BS.E', R.SUSPENSE],
  ['4311', 'Acomptes reçus sur commandes', T.LIABILITY, 'BS.P.C.3', R.CUSTOMER_PREPAYMENTS],
  ['44111', 'Fournisseurs', T.LIABILITY, 'BS.P.C.4', R.PAYABLES],
  ['4614111', 'TVA en aval – taux normal (sous-compte de 461411)', T.LIABILITY, 'BS.P.C.8a', R.VAT_OUTPUT_STANDARD],
  ['4614112', 'TVA en aval – taux réduits (sous-compte de 461411)', T.LIABILITY, 'BS.P.C.8a', R.VAT_OUTPUT_REDUCED],
  [
    '4614113',
    'TVA en aval – autoliquidation, services reçus (sous-compte de 461411)',
    T.LIABILITY,
    'BS.P.C.8a',
    R.VAT_OUTPUT_REVERSE_CHARGE,
  ],
  [
    '461418',
    'TVA – Autres dettes (TVA due à d’autres États membres, guichet unique OSS)',
    T.LIABILITY,
    'BS.P.C.8a',
    R.VAT_OUTPUT_OSS,
  ],
  ['461412', 'TVA à payer', T.LIABILITY, 'BS.P.C.8a', R.VAT_SETTLEMENT],
  // Classe 5 – Comptes financiers
  ['5131', 'Banques et CCP : avoirs', T.ASSET, 'BS.D.IV', R.BANK],
  ['518', 'Autres avoirs (prestataires de paiement)', T.ASSET, 'BS.D.IV', R.PROCESSOR_CLEARING],
  ['516', 'Caisse', T.ASSET, 'BS.D.IV', R.CASH],
  ['5171', 'Virements internes : solde débiteur', T.ASSET, 'BS.D.IV', R.CASH_IN_TRANSIT],
  // Classe 1 – Capitaux propres
  ['101', 'Capital souscrit', T.EQUITY, 'BS.P.A.I'],
  ['10611', 'Prélèvements privés en numéraire de l’exploitant', T.EQUITY, 'BS.P.A.EXP', R.OWNER_DRAWINGS],
  [
    '10622',
    'Suppléments d’apports privés de l’exploitant – avoirs privés',
    T.EQUITY,
    'BS.P.A.EXP',
    R.OWNER_CONTRIBUTIONS,
  ],
  ['1411', 'Résultats reportés en instance d’affectation', T.EQUITY, 'BS.P.A.V', R.RETAINED_EARNINGS],
  ['142', 'Résultat de l’exercice', T.EQUITY, 'BS.P.A.VI', R.ANNUAL_RESULT],
  // Classe 7 – Produits (7033 Prestations de services non visées ci-dessus, 7061 Ventes de marchandises)
  ['70331', 'Prestations de services – TVA 17 %', T.REVENUE, 'PL.1', R.REVENUE_STANDARD, C.OUT_STANDARD],
  ['70332', 'Prestations de services – TVA 8 %', T.REVENUE, 'PL.1', R.REVENUE_REDUCED, C.OUT_REDUCED],
  ['70333', 'Prestations de services – TVA 3 %', T.REVENUE, 'PL.1', u, C.OUT_REDUCED_2],
  ['70334', 'Prestations de services – TVA 14 %', T.REVENUE, 'PL.1', u, OUT_INTERMEDIATE],
  [
    '70335',
    'Prestations de services intracommunautaires (autoliquidation par le preneur)',
    T.REVENUE,
    'PL.1',
    R.REVENUE_EU_REVERSE_CHARGE,
    C.OUT_EU_REVERSE_CHARGE,
  ],
  ['70336', 'Prestations de services à des non-assujettis UE (guichet unique OSS)', T.REVENUE, 'PL.1', R.REVENUE_OSS],
  ['70337', 'Prestations de services hors UE', T.REVENUE, 'PL.1', R.REVENUE_THIRD_COUNTRY, C.OUT_EXPORT_SERVICES],
  ['70338', 'Opérations non imposables au Luxembourg (autres)', T.REVENUE, 'PL.1', u, C.OUT_NON_TAXABLE],
  ['70611', 'Ventes de marchandises – exportations', T.REVENUE, 'PL.1', R.REVENUE_TAX_FREE, C.OUT_ZERO],
  ['70612', 'Ventes de marchandises – livraisons intracommunautaires', T.REVENUE, 'PL.1', u, OUT_ICL],
  ['7093', 'RRR sur prestations de services', T.REVENUE, 'PL.1', R.REVENUE_REDUCTIONS],
  ['7442', 'Plus-values de cession d’immobilisations corporelles', T.REVENUE, 'PL.4', R.ASSET_DISPOSAL_GAIN],
  ['75562', 'Escomptes obtenus – autres', T.REVENUE, 'PL.11', R.CASH_DISCOUNTS_RECEIVED],
  ['7562', 'Gains de change – autres', T.REVENUE, 'PL.11', R.FX_GAIN],
  // Classe 6 – Charges
  ['60611', 'Achats de marchandises – TVA 17 % (sous-compte de 6061)', T.EXPENSE, 'PL.5a', u, C.IN_STANDARD],
  ['60612', 'Achats de marchandises – TVA taux réduits (sous-compte de 6061)', T.EXPENSE, 'PL.5a', u, C.IN_REDUCED],
  ['60761', 'Variation des stocks de marchandises', T.EXPENSE, 'PL.5a', R.COST_OF_GOODS_SOLD],
  ['6138', 'Autres rémunérations d’intermédiaires et honoraires', T.EXPENSE, 'PL.5b', R.EXPENSE_DEFAULT],
  [
    '61381',
    'Prestations de tiers UE (autoliquidation)',
    T.EXPENSE,
    'PL.5b',
    R.EXPENSE_REVERSE_CHARGE_EU,
    C.RC_EU_SERVICES,
  ],
  [
    '61382',
    'Prestations de tiers hors UE (autoliquidation)',
    T.EXPENSE,
    'PL.5b',
    R.EXPENSE_REVERSE_CHARGE_THIRD_COUNTRY,
    C.RC_THIRD_COUNTRY,
  ],
  ['61532', 'Frais de télécommunication', T.EXPENSE, 'PL.5b'],
  ['61334', 'Frais sur moyens de paiement électroniques', T.EXPENSE, 'PL.5b', R.PAYMENT_FEES],
  [
    '6333',
    'DCV sur autres installations, outillage et mobilier (y compris matériel roulant)',
    T.EXPENSE,
    'PL.7a',
    R.DEPRECIATION,
  ],
  ['6442', 'Moins-values de cession d’immobilisations corporelles', T.EXPENSE, 'PL.8', R.ASSET_DISPOSAL_LOSS],
  ['6451', 'Pertes sur créances irrécouvrables – ventes et prestations de services', T.EXPENSE, 'PL.8', R.BAD_DEBT],
  ['7553', 'Intérêts de retard', T.REVENUE, 'PL.11', R.DEFAULT_INTEREST_INCOME],
  ['7488', 'Indemnités de recouvrement et frais de rappel', T.REVENUE, 'PL.4', R.DUNNING_CHARGES_INCOME],
  ['61336', 'Frais de recouvrement', T.EXPENSE, 'PL.5b', R.COLLECTION_COSTS],
  ['6488', 'Charges d’exploitation diverses (écarts d’arrondi)', T.EXPENSE, 'PL.8', R.ROUNDING],
  ['65562', 'Escomptes accordés – autres', T.EXPENSE, 'PL.14', R.CASH_DISCOUNTS_GRANTED],
  ['6562', 'Pertes de change – autres', T.EXPENSE, 'PL.14', R.FX_LOSS],
  // Comptes techniques (hors PCN)
  ['9990', 'Bilan d’ouverture (compte technique)', T.STATISTICAL, 'STAT', R.OPENING_BALANCE],
  ['9991', 'Bilan d’ouverture – clients', T.STATISTICAL, 'STAT', R.OPENING_BALANCE_RECEIVABLES],
  ['9992', 'Bilan d’ouverture – fournisseurs', T.STATISTICAL, 'STAT', R.OPENING_BALANCE_PAYABLES],
];
/**
 * eCDF monthly/quarterly return (TVA_DECM / TVA_DECT): line numbers and sums per the AED form and validation rules
 * (2025/2026 editions). Rate columns: 17 % 701/702, 14 % 703/704, 8 % 705/706, 3 % 031/040.
 */
const TAX_CODES: ChartTemplateTaxCode[] = [
  {
    code: C.OUT_STANDARD,
    name: 'TVA 17 %',
    kind: K.OUTPUT,
    rate: 17,
    accountRole: R.VAT_OUTPUT_STANDARD,
    baseBox: '701',
    taxBox: '702',
  },
  {
    code: OUT_INTERMEDIATE,
    name: 'TVA 14 %',
    kind: K.OUTPUT,
    rate: 14,
    accountRole: R.VAT_OUTPUT_REDUCED,
    baseBox: '703',
    taxBox: '704',
  },
  {
    code: C.OUT_REDUCED,
    name: 'TVA 8 %',
    kind: K.OUTPUT,
    rate: 8,
    accountRole: R.VAT_OUTPUT_REDUCED,
    baseBox: '705',
    taxBox: '706',
  },
  {
    code: C.OUT_REDUCED_2,
    name: 'TVA 3 %',
    kind: K.OUTPUT,
    rate: 3,
    accountRole: R.VAT_OUTPUT_REDUCED,
    baseBox: '031',
    taxBox: '040',
  },
  {
    code: C.OUT_ZERO,
    name: 'Livraisons à l’exportation exonérées (art. 43/1/a et b)',
    kind: K.EXEMPT,
    rate: 0,
    baseBox: '014',
  },
  {
    code: OUT_ICL,
    name: 'Livraisons intracommunautaires exonérées (art. 43/1/d, e et f)',
    kind: K.EXEMPT,
    rate: 0,
    baseBox: '457',
    ecSalesList: true,
  },
  {
    code: C.OUT_EU_REVERSE_CHARGE,
    name: 'Prestations de services à des identifiés TVA UE, preneur redevable (art. 17/1/b)',
    kind: K.EXEMPT,
    rate: 0,
    baseBox: '423',
    ecSalesList: true,
  },
  {
    code: C.OUT_OSS,
    name: 'OSS : TVA due dans un autre État membre',
    kind: K.OUTPUT,
    rate: null,
    accountRole: R.VAT_OUTPUT_OSS,
    baseBox: '226',
    oss: true,
  },
  {
    code: C.OUT_EXPORT_SERVICES,
    name: 'Prestations de services hors UE (lieu à l’étranger)',
    kind: K.EXEMPT,
    rate: 0,
    baseBox: '019',
  },
  {
    code: C.OUT_NON_TAXABLE,
    name: 'Autres opérations réalisées (imposables) à l’étranger',
    kind: K.EXEMPT,
    rate: 0,
    baseBox: '019',
  },
  {
    code: C.IN_STANDARD,
    name: 'TVA en amont 17 %',
    kind: K.INPUT,
    rate: 17,
    accountRole: R.VAT_INPUT_STANDARD,
    taxBox: '458',
  },
  {
    code: C.IN_REDUCED,
    name: 'TVA en amont 8 %',
    kind: K.INPUT,
    rate: 8,
    accountRole: R.VAT_INPUT_REDUCED,
    taxBox: '458',
  },
  { code: C.IN_NONE, name: 'Sans TVA en amont', kind: K.EXEMPT, rate: 0 },
  {
    code: C.RC_EU_SERVICES,
    name: 'Autoliquidation – services reçus d’assujettis UE 17 %',
    kind: K.REVERSE_CHARGE,
    rate: 17,
    accountRole: R.VAT_INPUT_REVERSE_CHARGE,
    reverseAccountRole: R.VAT_OUTPUT_REVERSE_CHARGE,
    baseBox: '741',
    taxBox: '742',
    reverseTaxBox: '461',
  },
  {
    code: C.RC_THIRD_COUNTRY,
    name: 'Autoliquidation – services reçus de prestataires hors UE 17 %',
    kind: K.REVERSE_CHARGE,
    rate: 17,
    accountRole: R.VAT_INPUT_REVERSE_CHARGE,
    reverseAccountRole: R.VAT_OUTPUT_REVERSE_CHARGE,
    baseBox: '751',
    taxBox: '752',
    reverseTaxBox: '461',
  },
];

export const LU_PCN_TEMPLATE: ChartTemplate = {
  key: 'LU-PCN',
  country: 'LU',
  name: 'Plan comptable normalisé (PCN 2020)',
  description: 'Plan comptable normalisé luxembourgeois – classes 1 à 7 (obligatoire, dépôt eCDF et FAIA).',
  accountLength: 6,
  accounts: buildAccounts(ROWS),
  taxCodes: TAX_CODES,
  source:
    'Curated subset of the Luxembourg PCN 2020 (règlement grand-ducal du 12 septembre 2019). Account numbers and ' +
    'their balance sheet / P&L mapping checked against a published PCN 2020 listing (EY Luxembourg, 2025 edition); ' +
    '7-digit VAT accounts (4216111–4216113, 4614111–4614113) and 5-digit revenue / purchase splits (70331–70338, ' +
    '70611/70612, 60611/60612, 61381/61382, 22351) are Decabill sub-accounts below the PCN level; 999x technical ' +
    'opening accounts are outside the PCN. Sole traders and SENC/SCS below EUR 100,000 turnover are exempt from the ' +
    'PCN. eCDF VAT return line numbers and sums per the AED TVA_DECM form and validation rules (2025/2026). ' +
    'Statements per the loi modifiée du 19 décembre 2002 (bilan art. 34, compte de profits et pertes art. 46).',
};

export const RATE_BASES = '701 + 901 + 703 + 903 + 705 + 905 + 031 + 033';

export const EXEMPTIONS = '457 + 014 + 015 + 016 + 017 + 481 + 482 + 226 + 018 + 423 + 424 + 019 + 419';
