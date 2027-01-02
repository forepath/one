import { type VatReturnDefinition } from '@forepath/decabill/backend/util-contributor-host';

import { RATE_BASES, EXEMPTIONS } from './chart-of-accounts.constants';

/** Computed boxes are evaluated in array order: every computed box only references boxes listed before it. */
export const PERIODIC: VatReturnDefinition = {
  key: 'LU-TVA',
  name: 'Déclaration de TVA mensuelle / trimestrielle (eCDF)',
  kind: 'periodic',
  periods: ['month', 'quarter'],
  boxes: [
    // I. Calcul du chiffre d'affaires imposable
    { box: '455', label: 'Prélèvements privés de biens et affectation de biens (art. 13)', kind: 'manual' },
    { box: '456', label: 'Utilisation privée de biens et prélèvements privés de services (art. 16)', kind: 'manual' },
    {
      box: '457',
      label:
        'Livraisons intracommunautaires de biens à des identifiés TVA dans un autre État membre (art. 43/1/d, e et f)',
      kind: 'base',
    },
    { box: '014', label: 'Livraisons à l’exportation (art. 43/1/a et b)', kind: 'base' },
    { box: '015', label: 'Autres exonérations (art. 43 et 60bis)', kind: 'manual' },
    { box: '016', label: 'Autres exonérations (art. 44 et 56quater)', kind: 'manual' },
    { box: '017', label: 'Tabacs fabriqués dont la TVA a été perçue à la source', kind: 'manual' },
    { box: '481', label: 'Opérations sous le régime de franchise national (art. 57bis)', kind: 'manual' },
    { box: '482', label: 'Opérations sous le régime de franchise transfrontalier (art. 57quater)', kind: 'manual' },
    {
      box: '226',
      label: 'Opérations relevant des régimes particuliers OSS / IOSS (art. 56quinquies à 56septies)',
      kind: 'base',
    },
    { box: '018', label: 'Livraisons subséquentes dans le cadre d’opérations triangulaires', kind: 'manual' },
    {
      box: '423',
      label:
        'Prestations de services à des identifiés TVA UE, non exonérées dans l’État membre du preneur (art. 17/1/b)',
      kind: 'base',
    },
    {
      box: '424',
      label: 'Prestations de services à des identifiés TVA UE, exonérées dans l’État membre du preneur',
      kind: 'manual',
    },
    { box: '019', label: 'Autres opérations réalisées (imposables) à l’étranger', kind: 'base' },
    {
      box: '419',
      label: 'Opérations à l’intérieur du pays pour lesquelles le preneur est le redevable',
      kind: 'manual',
    },
    // II.A Ventilation du chiffre d'affaires imposable
    { box: '701', label: 'Base imposable 17 %', kind: 'base' },
    { box: '702', label: 'TVA 17 %', kind: 'tax' },
    { box: '901', label: 'Base imposable 16 % (taux temporaire 2023)', kind: 'manual' },
    { box: '902', label: 'TVA 16 % (taux temporaire 2023)', kind: 'manual' },
    { box: '703', label: 'Base imposable 14 %', kind: 'base' },
    { box: '704', label: 'TVA 14 %', kind: 'tax' },
    { box: '903', label: 'Base imposable 13 % (taux temporaire 2023)', kind: 'manual' },
    { box: '904', label: 'TVA 13 % (taux temporaire 2023)', kind: 'manual' },
    { box: '705', label: 'Base imposable 8 %', kind: 'base' },
    { box: '706', label: 'TVA 8 %', kind: 'tax' },
    { box: '905', label: 'Base imposable 7 % (taux temporaire 2023)', kind: 'manual' },
    { box: '906', label: 'TVA 7 % (taux temporaire 2023)', kind: 'manual' },
    { box: '031', label: 'Base imposable 3 %', kind: 'base' },
    { box: '040', label: 'TVA 3 %', kind: 'tax' },
    { box: '033', label: 'Base imposable à un autre taux (taux en 403)', kind: 'manual' },
    { box: '042', label: 'TVA à un autre taux', kind: 'manual' },
    {
      box: '454',
      label: 'Total des ventes / recettes',
      kind: 'computed',
      formula: `${RATE_BASES} + ${EXEMPTIONS} - 455 - 456`,
    },
    { box: '012', label: 'A. Chiffre d’affaires global', kind: 'computed', formula: '454 + 455 + 456' },
    { box: '021', label: 'B. Exonérations et montants déductibles', kind: 'computed', formula: EXEMPTIONS },
    { box: '022', label: 'C. Chiffre d’affaires imposable (012 − 021)', kind: 'computed', formula: '012 - 021' },
    { box: '037', label: 'Ventilation du chiffre d’affaires imposable – base', kind: 'computed', formula: RATE_BASES },
    {
      box: '046',
      label: 'Ventilation du chiffre d’affaires imposable – taxe',
      kind: 'computed',
      formula: '702 + 902 + 704 + 904 + 706 + 906 + 040 + 042',
    },
    // II.B–D Acquisitions intracommunautaires et importations (totaux saisis manuellement)
    { box: '051', label: 'Acquisitions intracommunautaires de biens – base (total)', kind: 'manual' },
    { box: '056', label: 'Acquisitions intracommunautaires de biens – taxe (total)', kind: 'manual' },
    { box: '152', label: 'Acquisitions dans le cadre d’opérations triangulaires', kind: 'manual' },
    { box: '065', label: 'Importations de biens – base (total)', kind: 'manual' },
    { box: '407', label: 'Importations de biens – taxe (total)', kind: 'manual' },
    // II.E Prestations de services à déclarer par le preneur redevable
    { box: '741', label: 'Services reçus d’assujettis UE, non exonérés – base 17 %', kind: 'base' },
    { box: '742', label: 'Services reçus d’assujettis UE, non exonérés – taxe 17 %', kind: 'tax' },
    { box: '743', label: 'Services reçus d’assujettis UE – base 14 %', kind: 'manual' },
    { box: '744', label: 'Services reçus d’assujettis UE – taxe 14 %', kind: 'manual' },
    { box: '745', label: 'Services reçus d’assujettis UE – base 8 %', kind: 'manual' },
    { box: '746', label: 'Services reçus d’assujettis UE – taxe 8 %', kind: 'manual' },
    { box: '431', label: 'Services reçus d’assujettis UE – base 3 %', kind: 'manual' },
    { box: '432', label: 'Services reçus d’assujettis UE – taxe 3 %', kind: 'manual' },
    { box: '435', label: 'Services reçus d’assujettis UE, exonérés à l’intérieur du pays', kind: 'manual' },
    { box: '751', label: 'Services reçus d’assujettis hors UE – base 17 %', kind: 'base' },
    { box: '752', label: 'Services reçus d’assujettis hors UE – taxe 17 %', kind: 'tax' },
    { box: '753', label: 'Services reçus d’assujettis hors UE – base 14 %', kind: 'manual' },
    { box: '754', label: 'Services reçus d’assujettis hors UE – taxe 14 %', kind: 'manual' },
    { box: '755', label: 'Services reçus d’assujettis hors UE – base 8 %', kind: 'manual' },
    { box: '756', label: 'Services reçus d’assujettis hors UE – taxe 8 %', kind: 'manual' },
    { box: '441', label: 'Services reçus d’assujettis hors UE – base 3 %', kind: 'manual' },
    { box: '442', label: 'Services reçus d’assujettis hors UE – taxe 3 %', kind: 'manual' },
    { box: '445', label: 'Services reçus d’assujettis hors UE, exonérés', kind: 'manual' },
    {
      box: '436',
      label: 'Services reçus d’assujettis UE, non exonérés – base',
      kind: 'computed',
      formula: '741 + 743 + 745 + 431',
    },
    {
      box: '462',
      label: 'Services reçus d’assujettis UE, non exonérés – taxe',
      kind: 'computed',
      formula: '742 + 744 + 746 + 432',
    },
    {
      box: '463',
      label: 'Services reçus d’assujettis hors UE – base',
      kind: 'computed',
      formula: '751 + 753 + 755 + 441 + 445',
    },
    {
      box: '464',
      label: 'Services reçus d’assujettis hors UE – taxe',
      kind: 'computed',
      formula: '752 + 754 + 756 + 442',
    },
    {
      box: '765',
      label: 'Services reçus d’assujettis établis au Luxembourg (preneur redevable) – base',
      kind: 'manual',
    },
    {
      box: '766',
      label: 'Services reçus d’assujettis établis au Luxembourg (preneur redevable) – taxe',
      kind: 'manual',
    },
    {
      box: '409',
      label: 'E. Prestations de services – total base',
      kind: 'computed',
      formula: '436 + 435 + 463 + 765',
    },
    { box: '410', label: 'E. Prestations de services – total taxe', kind: 'computed', formula: '462 + 464 + 766' },
    { box: '768', label: 'F. Livraisons de biens à déclarer par l’acquéreur redevable – taxe', kind: 'manual' },
    { box: '227', label: 'G. Régime particulier suspensif : régularisation (art. 60bis)', kind: 'manual' },
    {
      box: '076',
      label: 'H. Total de la taxe en aval',
      kind: 'computed',
      formula: '046 + 056 + 407 + 410 + 768 + 227',
    },
    // III. Calcul de la taxe déductible
    { box: '458', label: 'Achats de biens et de services à l’intérieur du pays (art. 48/1/a)', kind: 'tax' },
    { box: '459', label: 'Acquisitions intracommunautaires de biens (art. 48/1/b)', kind: 'manual' },
    { box: '460', label: 'Importations de biens (art. 48/1/c)', kind: 'manual' },
    { box: '090', label: 'Affectations de biens (art. 48/1/d)', kind: 'manual' },
    { box: '461', label: 'Taxe déclarée comme débiteur (points II.E et F)', kind: 'tax' },
    { box: '092', label: 'Taxe acquittée comme caution solidaire', kind: 'manual' },
    { box: '228', label: 'Taxe régularisée – régime particulier suspensif (art. 60bis)', kind: 'manual' },
    {
      box: '093',
      label: 'A. Total de la taxe en amont',
      kind: 'computed',
      formula: '458 + 459 + 460 + 090 + 461 + 092 + 228',
    },
    {
      box: '094',
      label: 'Taxe en amont non déductible – opérations exonérées (art. 44, 56quater, 57bis …)',
      kind: 'manual',
    },
    { box: '095', label: 'Taxe en amont non déductible – prorata (art. 50)', kind: 'manual' },
    { box: '097', label: 'B. Total de la taxe en amont non déductible', kind: 'computed', formula: '094 + 095' },
    {
      box: '102',
      label: 'C. Total de la taxe en amont déductible (093 − 097)',
      kind: 'computed',
      formula: '093 - 097',
    },
    // IV. Calcul de l'excédent
    { box: '103', label: 'A. Total de la taxe en aval (report II.H)', kind: 'computed', formula: '076' },
    { box: '104', label: 'B. Total de la taxe en amont déductible (report III.C)', kind: 'computed', formula: '102' },
    {
      box: '105',
      label: 'C. Excédent : à payer (+) / à récupérer (−) (103 − 104)',
      kind: 'computed',
      formula: '103 - 104',
    },
  ],
  resultBox: '105',
  filingChannel: 'eCDF (plateforme électronique de collecte des données financières)',
  filingUrl: 'https://ecdf.b2g.etat.lu',
  dueRule: 'Before the 15th day of the month after the period (filing and payment)',
};

export const ANNUAL: VatReturnDefinition = {
  ...PERIODIC,
  key: 'LU-TVA-ANNUAL',
  // The annual form uses partly different line numbers (e.g. 013 instead of 457 for intra-EU supplies); the periodic
  // layout is reused here as a working aid only.
  name: 'Déclaration de TVA annuelle (eCDF) – lignes au format périodique',
  kind: 'annual',
  periods: ['year'],
  dueRule: 'Before 1 May of the following year',
};

export const ESL: VatReturnDefinition = {
  key: 'LU-ESL',
  name: 'État récapitulatif (livraisons et prestations intracommunautaires)',
  kind: 'ec_sales_list',
  periods: ['month', 'quarter'],
  boxes: [],
  filingChannel: 'eCDF',
  filingUrl: 'https://ecdf.b2g.etat.lu',
  dueRule:
    'Before the 25th day of the month after the period (goods monthly unless intra-EU supplies ≤ EUR 50,000 per ' +
    'quarter; services may be filed quarterly)',
};

export const OSS: VatReturnDefinition = {
  key: 'EU-OSS',
  name: 'Guichet unique OSS (régime Union)',
  kind: 'oss',
  periods: ['quarter'],
  boxes: [],
  filingChannel: 'AED – MyGuichet.lu / eCDF',
  filingUrl: 'https://guichet.public.lu',
  dueRule: 'End of the month after the quarter; payment must arrive by the same date',
};
