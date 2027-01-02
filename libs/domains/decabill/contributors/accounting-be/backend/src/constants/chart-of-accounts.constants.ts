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
/** Custom template code: livraisons intracommunautaires (grille 46 + relevé intracommunautaire). */
const OUT_ICL = 'OUT_ICL';
const ROWS: TemplateRow[] = [
  // Classe 2 – Immobilisations
  ['211000', 'Concessions, brevets, licences, logiciels', T.ASSET, 'BS.II'],
  ['241000', 'Matériel de bureau et informatique', T.ASSET, 'BS.III', R.FIXED_ASSETS],
  ['241100', 'Petit matériel (faible valeur)', T.ASSET, 'BS.III', R.LOW_VALUE_ASSETS],
  ['260000', 'Autres immobilisations corporelles (pas de pool fiscal en Belgique)', T.ASSET, 'BS.III', R.ASSET_POOL],
  // Classe 3 – Stocks
  ['340000', 'Marchandises – valeur d’acquisition', T.ASSET, 'BS.VI', R.INVENTORY],
  // Classe 4 – Créances et dettes à un an au plus
  ['400000', 'Clients', T.ASSET, 'BS.VII.A', R.RECEIVABLES],
  ['411000', 'TVA à récupérer – taux normal', T.ASSET, 'BS.VII.B', R.VAT_INPUT_STANDARD],
  ['411100', 'TVA à récupérer – taux réduits', T.ASSET, 'BS.VII.B', R.VAT_INPUT_REDUCED],
  ['411200', 'TVA à récupérer – autoliquidation', T.ASSET, 'BS.VII.B', R.VAT_INPUT_REVERSE_CHARGE],
  ['411800', 'Acomptes TVA versés (compte-provisions TVA)', T.ASSET, 'BS.VII.B', R.VAT_PREPAYMENTS],
  ['416100', 'Créances diverses – prestataires de paiement', T.ASSET, 'BS.VII.B', R.PROCESSOR_CLEARING],
  ['499000', 'Comptes d’attente', T.ASSET, 'BS.VII.B', R.SUSPENSE],
  ['440000', 'Fournisseurs', T.LIABILITY, 'BS.P.IX.C', R.PAYABLES],
  ['451000', 'TVA à payer – taux normal', T.LIABILITY, 'BS.P.IX.E', R.VAT_OUTPUT_STANDARD],
  ['451100', 'TVA à payer – taux réduits', T.LIABILITY, 'BS.P.IX.E', R.VAT_OUTPUT_REDUCED],
  ['451200', 'TVA due – autoliquidation (cocontractant)', T.LIABILITY, 'BS.P.IX.E', R.VAT_OUTPUT_REVERSE_CHARGE],
  ['451300', 'TVA due dans d’autres États membres (guichet unique OSS)', T.LIABILITY, 'BS.P.IX.E', R.VAT_OUTPUT_OSS],
  ['451800', 'Compte courant TVA (décompte)', T.LIABILITY, 'BS.P.IX.E', R.VAT_SETTLEMENT],
  ['460000', 'Acomptes reçus sur commandes', T.LIABILITY, 'BS.P.IX.D', R.CUSTOMER_PREPAYMENTS],
  // Classe 5 – Placements de trésorerie et valeurs disponibles
  ['550000', 'Établissements de crédit – comptes courants', T.ASSET, 'BS.IX', R.BANK],
  ['570000', 'Caisses – espèces', T.ASSET, 'BS.IX', R.CASH],
  ['580000', 'Virements internes', T.ASSET, 'BS.IX', R.CASH_IN_TRANSIT],
  // Classe 1 – Fonds propres
  ['100000', 'Capital / apport', T.EQUITY, 'BS.P.I'],
  ['100100', 'Compte de l’exploitant – prélèvements', T.EQUITY, 'BS.P.EXP', R.OWNER_DRAWINGS],
  ['100200', 'Compte de l’exploitant – apports', T.EQUITY, 'BS.P.EXP', R.OWNER_CONTRIBUTIONS],
  ['140000', 'Bénéfice reporté', T.EQUITY, 'BS.P.IV', R.RETAINED_EARNINGS],
  ['141000', 'Perte reportée', T.EQUITY, 'BS.P.IV'],
  ['149000', 'Résultat de l’exercice à affecter', T.EQUITY, 'BS.P.IV', R.ANNUAL_RESULT],
  // Classe 7 – Produits
  ['700000', 'Ventes et prestations de services – TVA 21 %', T.REVENUE, 'PL.70', R.REVENUE_STANDARD, C.OUT_STANDARD],
  ['700100', 'Ventes et prestations de services – TVA 6 %', T.REVENUE, 'PL.70', R.REVENUE_REDUCED, C.OUT_REDUCED],
  ['700200', 'Ventes et prestations de services – TVA 12 %', T.REVENUE, 'PL.70', u, C.OUT_REDUCED_2],
  ['700300', 'Exportations (exonérées)', T.REVENUE, 'PL.70', R.REVENUE_TAX_FREE, C.OUT_ZERO],
  ['700310', 'Livraisons intracommunautaires exonérées', T.REVENUE, 'PL.70', u, OUT_ICL],
  [
    '700400',
    'Prestations de services intracommunautaires (autoliquidation par le preneur)',
    T.REVENUE,
    'PL.70',
    R.REVENUE_EU_REVERSE_CHARGE,
    C.OUT_EU_REVERSE_CHARGE,
  ],
  ['700500', 'Prestations de services à des non-assujettis UE (guichet unique OSS)', T.REVENUE, 'PL.70', R.REVENUE_OSS],
  ['700600', 'Prestations de services hors UE', T.REVENUE, 'PL.70', R.REVENUE_THIRD_COUNTRY, C.OUT_EXPORT_SERVICES],
  ['700700', 'Opérations non imposables en Belgique (autres)', T.REVENUE, 'PL.70', u, C.OUT_NON_TAXABLE],
  ['708000', 'Remises, ristournes et rabais accordés', T.REVENUE, 'PL.70', R.REVENUE_REDUCTIONS],
  ['754000', 'Différences de change (produits)', T.REVENUE, 'PL.75', R.FX_GAIN],
  ['757000', 'Escomptes obtenus', T.REVENUE, 'PL.75', R.CASH_DISCOUNTS_RECEIVED],
  ['763000', 'Plus-values sur réalisation d’actifs immobilisés', T.REVENUE, 'PL.76', R.ASSET_DISPOSAL_GAIN],
  // Classe 6 – Charges
  ['604000', 'Achats de marchandises – TVA 21 %', T.EXPENSE, 'PL.60', u, C.IN_STANDARD],
  ['604100', 'Achats de marchandises – TVA taux réduits', T.EXPENSE, 'PL.60', u, C.IN_REDUCED],
  ['609400', 'Variation des stocks de marchandises', T.EXPENSE, 'PL.60', R.COST_OF_GOODS_SOLD],
  ['612200', 'Téléphone et internet', T.EXPENSE, 'PL.61'],
  ['613000', 'Services et biens divers – prestations de tiers', T.EXPENSE, 'PL.61', R.EXPENSE_DEFAULT],
  [
    '613100',
    'Services de prestataires UE (autoliquidation)',
    T.EXPENSE,
    'PL.61',
    R.EXPENSE_REVERSE_CHARGE_EU,
    C.RC_EU_SERVICES,
  ],
  [
    '613200',
    'Services de prestataires hors UE (autoliquidation)',
    T.EXPENSE,
    'PL.61',
    R.EXPENSE_REVERSE_CHARGE_THIRD_COUNTRY,
    C.RC_THIRD_COUNTRY,
  ],
  ['613500', 'Logiciels et licences (abonnements)', T.EXPENSE, 'PL.61'],
  ['630200', 'Dotations aux amortissements sur immobilisations corporelles', T.EXPENSE, 'PL.630', R.DEPRECIATION],
  ['642000', 'Moins-values sur réalisation de créances commerciales', T.EXPENSE, 'PL.640', R.BAD_DEBT],
  ['751500', 'Intérêts de retard', T.REVENUE, 'PL.75', R.DEFAULT_INTEREST_INCOME],
  ['743500', 'Indemnités de recouvrement et frais de rappel', T.REVENUE, 'PL.74', R.DUNNING_CHARGES_INCOME],
  ['613300', 'Frais de recouvrement de créances', T.EXPENSE, 'PL.61', R.COLLECTION_COSTS],
  // 649 is reserved for operating charges capitalised as restructuring costs; rounding goes to 643/8 (divers)
  ['643000', 'Charges d’exploitation diverses – écarts d’arrondi', T.EXPENSE, 'PL.640', R.ROUNDING],
  ['653000', 'Escomptes accordés', T.EXPENSE, 'PL.65', R.CASH_DISCOUNTS_GRANTED],
  ['654000', 'Différences de change (charges)', T.EXPENSE, 'PL.65', R.FX_LOSS],
  // unverified: 657 as the bank / payment fee account within 65 (charges financières diverses)
  ['657000', 'Frais bancaires et de paiement', T.EXPENSE, 'PL.65', R.PAYMENT_FEES],
  ['663000', 'Moins-values sur réalisation d’actifs immobilisés', T.EXPENSE, 'PL.66', R.ASSET_DISPOSAL_LOSS],
  // Comptes techniques (hors PCMN)
  ['999000', 'Bilan d’ouverture (compte technique)', T.STATISTICAL, 'STAT', R.OPENING_BALANCE],
  ['999100', 'Bilan d’ouverture – clients', T.STATISTICAL, 'STAT', R.OPENING_BALANCE_RECEIVABLES],
  ['999200', 'Bilan d’ouverture – fournisseurs', T.STATISTICAL, 'STAT', R.OPENING_BALANCE_PAYABLES],
];
/** Intervat grids: output tax for all rates in grid 54; input VAT in grid 59; purchase bases in 81–83. */
const TAX_CODES: ChartTemplateTaxCode[] = [
  {
    code: C.OUT_STANDARD,
    name: 'TVA 21 %',
    kind: K.OUTPUT,
    rate: 21,
    accountRole: R.VAT_OUTPUT_STANDARD,
    baseBox: '03',
    taxBox: '54',
  },
  {
    code: C.OUT_REDUCED,
    name: 'TVA 6 %',
    kind: K.OUTPUT,
    rate: 6,
    accountRole: R.VAT_OUTPUT_REDUCED,
    baseBox: '01',
    taxBox: '54',
  },
  {
    code: C.OUT_REDUCED_2,
    name: 'TVA 12 %',
    kind: K.OUTPUT,
    rate: 12,
    accountRole: R.VAT_OUTPUT_REDUCED,
    baseBox: '02',
    taxBox: '54',
  },
  { code: C.OUT_ZERO, name: 'Exportations et autres opérations exemptées', kind: K.EXEMPT, rate: 0, baseBox: '47' },
  {
    code: OUT_ICL,
    name: 'Livraisons intracommunautaires exemptées',
    kind: K.EXEMPT,
    rate: 0,
    baseBox: '46',
    ecSalesList: true,
  },
  {
    code: C.OUT_EU_REVERSE_CHARGE,
    name: 'Services intracommunautaires (art. 21, § 2), TVA due par le preneur',
    kind: K.EXEMPT,
    rate: 0,
    baseBox: '44',
    ecSalesList: true,
  },
  {
    code: C.OUT_OSS,
    name: 'OSS : TVA due dans un autre État membre',
    kind: K.OUTPUT,
    rate: null,
    accountRole: R.VAT_OUTPUT_OSS,
    oss: true,
  },
  {
    code: C.OUT_EXPORT_SERVICES,
    name: 'Services hors UE (lieu de prestation à l’étranger)',
    kind: K.EXEMPT,
    rate: 0,
    baseBox: '47',
  },
  {
    code: C.OUT_NON_TAXABLE,
    name: 'Opérations effectuées à l’étranger (autres)',
    kind: K.EXEMPT,
    rate: 0,
    baseBox: '47',
  },
  {
    code: C.IN_STANDARD,
    name: 'TVA déductible 21 %',
    kind: K.INPUT,
    rate: 21,
    accountRole: R.VAT_INPUT_STANDARD,
    baseBox: '82',
    taxBox: '59',
  },
  {
    code: C.IN_REDUCED,
    name: 'TVA déductible 6 %',
    kind: K.INPUT,
    rate: 6,
    accountRole: R.VAT_INPUT_REDUCED,
    baseBox: '82',
    taxBox: '59',
  },
  { code: C.IN_NONE, name: 'Achats sans TVA déductible', kind: K.EXEMPT, rate: 0, baseBox: '82' },
  {
    code: C.RC_EU_SERVICES,
    name: 'Autoliquidation – services intracommunautaires reçus 21 %',
    kind: K.REVERSE_CHARGE,
    rate: 21,
    accountRole: R.VAT_INPUT_REVERSE_CHARGE,
    reverseAccountRole: R.VAT_OUTPUT_REVERSE_CHARGE,
    baseBox: '88',
    taxBox: '55',
    reverseTaxBox: '59',
  },
  {
    code: C.RC_THIRD_COUNTRY,
    name: 'Autoliquidation – services de prestataires hors UE 21 %',
    kind: K.REVERSE_CHARGE,
    rate: 21,
    accountRole: R.VAT_INPUT_REVERSE_CHARGE,
    reverseAccountRole: R.VAT_OUTPUT_REVERSE_CHARGE,
    baseBox: '87',
    taxBox: '56',
    reverseTaxBox: '59',
  },
];

export const BE_PCMN_TEMPLATE: ChartTemplate = {
  key: 'BE-PCMN',
  country: 'BE',
  name: 'Plan comptable minimum normalisé (PCMN / MAR)',
  description: 'Plan comptable minimum normalisé belge – classes 1 à 7, sous-comptes à 6 chiffres (obligatoire).',
  accountLength: 6,
  accounts: buildAccounts(ROWS),
  taxCodes: TAX_CODES,
  source:
    'Curated subset of the Belgian PCMN (mandatory; arrêté royal du 21 octobre 2018); 6-digit sub-accounts and labels ' +
    'by Decabill. Unverified sub-account choices: 757 escomptes obtenus, 653 escomptes accordés, 657 frais bancaires, ' +
    '100100/100200 compte de l’exploitant, 149000 résultat à ' +
    'affecter (the Belgian balance sheet has no separate result line), 999xxx technical opening accounts (outside ' +
    'the PCMN). Statements per schéma abrégé (CSA). Intervat grids per the periodic return; purchase bases of reverse ' +
    'charge services must also be entered in grids 81–83 manually; OSS sales are not reported in grid 47 (unverified).',
};

export const OUTPUT_TAX = '54 + 55 + 56 + 57 + 61 + 63';

export const INPUT_TAX = '59 + 62 + 64';
