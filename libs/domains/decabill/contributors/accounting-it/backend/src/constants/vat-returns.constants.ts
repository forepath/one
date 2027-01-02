import { type VatReturnDefinition } from '@forepath/decabill/backend/util-contributor-host';

export const LIPE: VatReturnDefinition = {
  key: 'IT-LIPE',
  name: 'Comunicazione liquidazioni periodiche IVA (LIPE) – quadro VP',
  kind: 'periodic',
  periods: ['quarter'],
  boxes: [
    { box: 'VP2', label: 'Totale operazioni attive (al netto dell’IVA)', kind: 'base' },
    { box: 'VP3', label: 'Totale operazioni passive (al netto dell’IVA)', kind: 'base' },
    { box: 'VP4', label: 'IVA esigibile', kind: 'tax' },
    { box: 'VP5', label: 'IVA detratta', kind: 'tax' },
    { box: 'VP6', label: 'IVA dovuta (+) / a credito (−)', kind: 'computed', formula: 'VP4 - VP5' },
    { box: 'VP7', label: 'Debito periodo precedente non superiore a 100 euro', kind: 'manual' },
    { box: 'VP8', label: 'Credito periodo precedente', kind: 'manual' },
    { box: 'VP9', label: 'Credito anno precedente', kind: 'manual' },
    { box: 'VP10', label: 'Versamenti auto UE', kind: 'manual' },
    { box: 'VP11', label: 'Crediti d’imposta', kind: 'manual' },
    { box: 'VP12', label: 'Interessi dovuti per liquidazioni trimestrali', kind: 'manual' },
    { box: 'VP13', label: 'Acconto dovuto', kind: 'manual' },
    {
      box: 'VP14',
      label: 'IVA da versare (+) / a credito (−)',
      kind: 'computed',
      formula: 'VP4 - VP5 + VP7 - VP8 - VP9 - VP10 - VP11 + VP12 - VP13',
    },
  ],
  resultBox: 'VP14',
  filingChannel: 'Agenzia delle Entrate – servizi telematici (Fisconline / Entratel, directly or via an intermediary)',
  filingUrl: 'https://www.agenziaentrate.gov.it',
  dueRule:
    'End of the second month after the quarter (Q2: 30 September; Q4: end of February or with the annual return ' +
    'filed by then); payment of the liquidazione via F24 by the 16th (monthly) / 16th of the second month (quarterly)',
};

export const ANNUAL: VatReturnDefinition = {
  ...LIPE,
  key: 'IT-IVA-ANNUAL',
  name: 'Dichiarazione IVA annuale (riepilogo con identificativi VP)',
  kind: 'annual',
  periods: ['year'],
  dueRule: 'Between 1 February and 30 April of the following year',
};

export const INTRASTAT: VatReturnDefinition = {
  key: 'IT-INTRASTAT',
  name: 'Elenchi riepilogativi INTRASTAT (cessioni di beni / servizi resi)',
  kind: 'ec_sales_list',
  periods: ['month', 'quarter'],
  boxes: [],
  filingChannel: 'Agenzia delle Dogane e dei Monopoli (servizio telematico doganale)',
  filingUrl: 'https://www.adm.gov.it',
  dueRule: '25th day of the month after the period',
};

export const OSS: VatReturnDefinition = {
  key: 'EU-OSS',
  name: 'Dichiarazione OSS (regime UE)',
  kind: 'oss',
  periods: ['quarter'],
  boxes: [],
  filingChannel: 'Agenzia delle Entrate – portale OSS',
  filingUrl: 'https://www.agenziaentrate.gov.it',
  dueRule: 'End of the month after the quarter; payment must arrive by the same date',
};
