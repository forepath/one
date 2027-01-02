import { type VatReturnDefinition } from '@forepath/decabill/backend/util-contributor-host';

export const CA3: VatReturnDefinition = {
  key: 'FR-CA3',
  name: 'Déclaration de TVA CA3 (3310-CA3)',
  kind: 'periodic',
  periods: ['month', 'quarter'],
  // Amounts are rounded to the nearest euro on the return (notice 3310-NOT-CA3-SD, « arrondis fiscaux »); Decabill
  // shows exact amounts (no round-down).
  boxes: [
    { box: 'A1', label: 'Ventes, prestations de services', kind: 'computed', formula: '08 + 9B + 09 + T6' },
    { box: 'A2', label: 'Autres opérations imposables', kind: 'manual' },
    {
      box: 'A3',
      label: 'Achats de prestations de services réalisés auprès d’un assujetti non établi en France (art. 283-2)',
      kind: 'base',
    },
    { box: 'B2', label: 'Acquisitions intracommunautaires', kind: 'manual' },
    {
      box: 'B4',
      label: 'Achats de biens ou prestations auprès d’un assujetti non établi en France (art. 283-1)',
      kind: 'base',
    },
    { box: 'E1', label: 'Exportations hors UE', kind: 'base' },
    { box: 'E2', label: 'Autres opérations non imposables', kind: 'base' },
    { box: 'E3', label: 'Ventes à distance taxables dans un autre État membre (ventes B to C)', kind: 'manual' },
    {
      box: 'F2',
      label: 'Livraisons intracommunautaires à destination d’une personne assujettie (ventes B to B)',
      kind: 'base',
    },
    { box: '08', label: 'Taux normal 20 % – base hors taxe', kind: 'base' },
    { box: '08T', label: 'Taux normal 20 % – taxe due', kind: 'tax' },
    { box: '09', label: 'Taux réduit 5,5 % – base hors taxe', kind: 'base' },
    { box: '09T', label: 'Taux réduit 5,5 % – taxe due', kind: 'tax' },
    { box: '9B', label: 'Taux réduit 10 % – base hors taxe', kind: 'base' },
    { box: '9BT', label: 'Taux réduit 10 % – taxe due', kind: 'tax' },
    { box: 'T6', label: 'Opérations réalisées en France continentale au taux de 2,1 % – base', kind: 'base' },
    { box: 'T6T', label: 'Opérations réalisées en France continentale au taux de 2,1 % – taxe due', kind: 'tax' },
    {
      box: '08R',
      label: 'TVA autoliquidée sur achats A3/B4 – à reporter ligne 08 (base et taxe)',
      kind: 'tax',
    },
    { box: '15', label: 'TVA antérieurement déduite à reverser', kind: 'manual' },
    { box: '5B', label: 'Sommes à ajouter, y compris acompte congés', kind: 'manual' },
    {
      box: '16',
      label: 'Total de la TVA brute due (lignes 08 à 5B)',
      kind: 'computed',
      formula: '08T + 09T + 9BT + T6T + 08R + 15 + 5B',
    },
    { box: '17', label: 'Dont TVA sur acquisitions intracommunautaires (ligne B2)', kind: 'manual' },
    { box: '19', label: 'TVA déductible sur biens constituant des immobilisations', kind: 'manual' },
    { box: '20', label: 'TVA déductible sur autres biens et services', kind: 'tax' },
    { box: '21', label: 'Autre TVA à déduire', kind: 'manual' },
    { box: '22', label: 'Report du crédit apparaissant ligne 27 de la précédente déclaration', kind: 'manual' },
    { box: '2C', label: 'Sommes à imputer, y compris acompte congés', kind: 'manual' },
    { box: '23', label: 'Total TVA déductible (lignes 19 à 2C)', kind: 'computed', formula: '19 + 20 + 21 + 22 + 2C' },
    {
      box: 'TD',
      label: 'TVA due (ligne 16 – ligne 23) ; si négatif : crédit de TVA ligne 25 (ligne 23 – ligne 16)',
      kind: 'computed',
      formula: '08T + 09T + 9BT + T6T + 08R + 15 + 5B - 19 - 20 - 21 - 22 - 2C',
    },
    {
      box: '28',
      label: 'TVA nette due (ligne TD – ligne X5, crédit d’accise non modélisé) ; crédit si négatif',
      kind: 'computed',
      formula: '08T + 09T + 9BT + T6T + 08R + 15 + 5B - 19 - 20 - 21 - 22 - 2C',
    },
    { box: '29', label: 'Taxes assimilées calculées sur l’annexe n° 3310-A', kind: 'manual' },
    {
      box: '32',
      label: 'Total à payer (lignes 28 + 29 + Z5 – AB ; Z5/AB non modélisés)',
      kind: 'computed',
      formula: '08T + 09T + 9BT + T6T + 08R + 15 + 5B - 19 - 20 - 21 - 22 - 2C + 29',
    },
  ],
  resultBox: '28',
  filingChannel: 'impots.gouv.fr – espace professionnel (mode EFI) or EDI-TVA via a partner (mode EDI)',
  filingUrl: 'https://www.impots.gouv.fr/professionnel',
  dueRule:
    'Between the 15th and the 24th of the following month (date set by the SIE per company); quarterly filing only ' +
    'when the annual VAT due is below 4 000 €',
};

export const CA12: VatReturnDefinition = {
  ...CA3,
  key: 'FR-CA12',
  name: 'Déclaration annuelle de TVA CA12 (régime simplifié) – lignes au format CA3',
  kind: 'annual',
  periods: ['year'],
  dueRule: '2nd working day after 1 May of the following year (semi-annual acomptes in July and December)',
};

export const DES: VatReturnDefinition = {
  key: 'FR-DES',
  name: 'Déclaration européenne de services (DES) / état récapitulatif des clients (livraisons intracommunautaires)',
  kind: 'ec_sales_list',
  periods: ['month'],
  boxes: [],
  filingChannel: 'pro.douane.gouv.fr (téléservices DES and état récapitulatif TVA / EMEBI)',
  filingUrl: 'https://pro.douane.gouv.fr',
  dueRule: 'Within 10 working days after the month in which the VAT became chargeable (art. 289 B CGI)',
};

export const OSS: VatReturnDefinition = {
  key: 'EU-OSS',
  name: 'Guichet unique OSS (régime Union)',
  kind: 'oss',
  periods: ['quarter'],
  boxes: [],
  filingChannel: 'impots.gouv.fr – espace professionnel (guichet unique OSS)',
  filingUrl: 'https://www.impots.gouv.fr/professionnel',
  dueRule: 'End of the month after the quarter; payment must arrive by the same date',
};
