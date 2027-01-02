import { type VatReturnDefinition } from '@forepath/decabill/backend/util-contributor-host';

import { OUTPUT_TAX, INPUT_TAX } from './chart-of-accounts.constants';

export const PERIODIC: VatReturnDefinition = {
  key: 'BE-TVA',
  name: 'Déclaration périodique à la TVA (Intervat)',
  kind: 'periodic',
  periods: ['month', 'quarter'],
  boxes: [
    { box: '00', label: 'Opérations soumises à un régime particulier', kind: 'manual' },
    { box: '01', label: 'Opérations à 6 %', kind: 'base' },
    { box: '02', label: 'Opérations à 12 %', kind: 'base' },
    { box: '03', label: 'Opérations à 21 %', kind: 'base' },
    { box: '44', label: 'Services intracommunautaires (art. 21, § 2)', kind: 'base' },
    { box: '45', label: 'Opérations avec TVA due par le cocontractant', kind: 'manual' },
    { box: '46', label: 'Livraisons intracommunautaires exemptées et ventes ABC', kind: 'base' },
    { box: '47', label: 'Autres opérations exemptées et opérations effectuées à l’étranger', kind: 'base' },
    { box: '48', label: 'Notes de crédit relatives aux opérations des grilles 44 et 46', kind: 'manual' },
    { box: '49', label: 'Autres notes de crédit émises', kind: 'manual' },
    { box: '81', label: 'Achats – marchandises, matières premières et auxiliaires', kind: 'manual' },
    { box: '82', label: 'Achats – services et biens divers', kind: 'base' },
    { box: '83', label: 'Achats – biens d’investissement', kind: 'manual' },
    { box: '84', label: 'Notes de crédit reçues relatives aux grilles 86 et 88', kind: 'manual' },
    { box: '85', label: 'Autres notes de crédit reçues', kind: 'manual' },
    { box: '86', label: 'Acquisitions intracommunautaires et ventes ABC', kind: 'manual' },
    { box: '87', label: 'Autres opérations à l’entrée avec TVA due par le déclarant', kind: 'base' },
    { box: '88', label: 'Services intracommunautaires reçus (art. 21, § 2)', kind: 'base' },
    { box: '54', label: 'TVA due sur les opérations des grilles 01, 02 et 03', kind: 'tax' },
    { box: '55', label: 'TVA due sur les opérations des grilles 86 et 88', kind: 'tax' },
    { box: '56', label: 'TVA due sur les opérations de la grille 87', kind: 'tax' },
    { box: '57', label: 'TVA relative aux importations avec report de perception', kind: 'manual' },
    { box: '61', label: 'Diverses régularisations TVA en faveur de l’État', kind: 'manual' },
    { box: '63', label: 'TVA à reverser mentionnée sur les notes de crédit reçues', kind: 'manual' },
    { box: '59', label: 'TVA déductible', kind: 'tax' },
    { box: '62', label: 'Diverses régularisations TVA en faveur du déclarant', kind: 'manual' },
    { box: '64', label: 'TVA à récupérer mentionnée sur les notes de crédit délivrées', kind: 'manual' },
    { box: '71', label: 'Taxe due à l’État', kind: 'computed', formula: `${OUTPUT_TAX} - 59 - 62 - 64` },
    {
      box: '72',
      label: 'Sommes dues par l’État',
      kind: 'computed',
      formula: `${INPUT_TAX} - 54 - 55 - 56 - 57 - 61 - 63`,
    },
    { box: '91', label: 'Acompte de décembre (déclarants mensuels)', kind: 'manual' },
  ],
  resultBox: '71',
  filingChannel: 'Intervat (MyMinfin) or accounting software via API',
  filingUrl: 'https://finances.belgium.be/fr/E-services/Intervat',
  dueRule:
    'Monthly filers: 20th day of the month after the period; quarterly filers: 25th day of the month after the ' +
    'quarter (filing and payment, since 1 January 2025)',
};

export const LISTING: VatReturnDefinition = {
  key: 'BE-LISTING-IC',
  name: 'Relevé intracommunautaire (listing IC)',
  kind: 'ec_sales_list',
  periods: ['month', 'quarter'],
  boxes: [],
  filingChannel: 'Intervat',
  filingUrl: 'https://finances.belgium.be/fr/E-services/Intervat',
  dueRule:
    'Same deadline as the periodic return: 20th day of the month after the period (monthly), 25th day of the month ' +
    'after the quarter (quarterly)',
};

export const OSS: VatReturnDefinition = {
  key: 'EU-OSS',
  name: 'Guichet unique OSS (régime Union)',
  kind: 'oss',
  periods: ['quarter'],
  boxes: [],
  filingChannel: 'MyMinfin (OSS)',
  filingUrl: 'https://finances.belgium.be',
  dueRule: 'End of the month after the quarter; payment must arrive by the same date',
};
