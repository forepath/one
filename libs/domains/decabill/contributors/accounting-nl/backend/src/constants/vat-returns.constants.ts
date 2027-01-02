import { type VatReturnDefinition } from '@forepath/decabill/backend/util-contributor-host';

export const OB: VatReturnDefinition = {
  key: 'NL-OB',
  name: 'Aangifte omzetbelasting',
  kind: 'periodic',
  periods: ['quarter', 'month'],
  boxes: [
    { box: '1a', label: 'Leveringen/diensten belast met hoog tarief (omzet)', kind: 'base', roundDown: true },
    { box: '1aT', label: 'Btw rubriek 1a', kind: 'tax' },
    { box: '1b', label: 'Leveringen/diensten belast met laag tarief (omzet)', kind: 'base', roundDown: true },
    { box: '1bT', label: 'Btw rubriek 1b', kind: 'tax' },
    { box: '1c', label: 'Leveringen/diensten belast met overige tarieven, behalve 0 %', kind: 'manual' },
    { box: '1cT', label: 'Btw rubriek 1c', kind: 'manual' },
    { box: '1d', label: 'Privégebruik', kind: 'manual' },
    { box: '1dT', label: 'Btw rubriek 1d', kind: 'manual' },
    { box: '1e', label: 'Leveringen/diensten belast met 0 % of niet bij u belast', kind: 'manual' },
    {
      box: '2a',
      label: 'Leveringen/diensten waarbij de heffing van omzetbelasting naar u is verlegd (binnenland)',
      kind: 'manual',
    },
    { box: '2aT', label: 'Btw rubriek 2a', kind: 'manual' },
    { box: '3a', label: 'Leveringen naar landen buiten de EU (uitvoer)', kind: 'base', roundDown: true },
    { box: '3b', label: 'Leveringen naar of diensten in landen binnen de EU', kind: 'base', roundDown: true },
    { box: '3c', label: 'Installatie/afstandsverkopen binnen de EU', kind: 'manual' },
    { box: '4a', label: 'Leveringen/diensten uit landen buiten de EU', kind: 'base', roundDown: true },
    { box: '4aT', label: 'Btw rubriek 4a', kind: 'tax' },
    { box: '4b', label: 'Leveringen/diensten uit landen binnen de EU', kind: 'base', roundDown: true },
    { box: '4bT', label: 'Btw rubriek 4b', kind: 'tax' },
    {
      box: '5a',
      label: 'Verschuldigde omzetbelasting (rubrieken 1a t/m 4b)',
      kind: 'computed',
      formula: '1aT + 1bT + 1cT + 1dT + 2aT + 4aT + 4bT',
    },
    { box: '5b', label: 'Voorbelasting', kind: 'tax' },
    {
      box: '5c',
      label: 'Subtotaal (5a min 5b)',
      kind: 'computed',
      formula: '1aT + 1bT + 1cT + 1dT + 2aT + 4aT + 4bT - 5b',
    },
    {
      box: '5d',
      label: 'Vermindering volgens de kleineondernemersregeling (niet meer in gebruik sinds 2020)',
      kind: 'manual',
    },
    // unverified: sign handling of the estimate rubrieken 5e / 5f in 5g; they are shown for manual entry only.
    { box: '5e', label: 'Schatting vorige aangifte(n)', kind: 'manual' },
    { box: '5f', label: 'Schatting deze aangifte', kind: 'manual' },
    {
      box: '5g',
      label: 'Totaal te betalen / terug te vragen',
      kind: 'computed',
      formula: '1aT + 1bT + 1cT + 1dT + 2aT + 4aT + 4bT - 5b - 5d',
    },
  ],
  resultBox: '5g',
  filingChannel: 'Mijn Belastingdienst Zakelijk (or SBR software)',
  filingUrl: 'https://www.belastingdienst.nl',
  dueRule: 'End of the month after the period',
};

export const ICP: VatReturnDefinition = {
  key: 'NL-ICP',
  name: 'Opgaaf intracommunautaire prestaties (ICP)',
  kind: 'ec_sales_list',
  periods: ['quarter', 'month'],
  boxes: [],
  filingChannel: 'Mijn Belastingdienst Zakelijk',
  filingUrl: 'https://www.belastingdienst.nl',
  dueRule: 'End of the month after the period',
};

export const OSS: VatReturnDefinition = {
  key: 'EU-OSS',
  name: 'OSS-aangifte (EU-regeling)',
  kind: 'oss',
  periods: ['quarter'],
  boxes: [],
  filingChannel: 'Mijn Belastingdienst Zakelijk',
  filingUrl: 'https://www.belastingdienst.nl',
  dueRule: 'End of the month after the quarter; payment must arrive by the same date',
};
