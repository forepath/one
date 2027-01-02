import { type VatReturnDefinition } from '@forepath/decabill/backend/util-contributor-host';

import { SUPPLIES, DEDUCTIONS, OUTPUT_TAX, INPUT_TAX } from './chart-of-accounts.constants';

export const MWST: VatReturnDefinition = {
  key: 'CH-MWST',
  name: 'MWST-Abrechnung (effektive Methode)',
  kind: 'periodic',
  // Quarterly by default; monthly on request; yearly on request since 2025 (Art. 35 Abs. 1bis MWSTG, turnover up to
  // CHF 5,005,000, with Akontozahlungen). Semesters (Saldosteuersatz method) are not modelled.
  periods: ['quarter', 'month', 'year'],
  boxes: [
    {
      box: '200',
      label: 'Total der vereinbarten bzw. vereinnahmten Entgelte',
      kind: 'computed',
      formula: `${SUPPLIES} + ${DEDUCTIONS}`,
    },
    {
      box: '205',
      label: 'In Ziffer 200 enthaltene Entgelte aus optierten ausgenommenen Leistungen (Art. 22)',
      kind: 'manual',
    },
    { box: '220', label: 'Von der Steuer befreite Leistungen (u. a. Exporte, Art. 23)', kind: 'base' },
    { box: '221', label: 'Leistungen im Ausland (Ort der Leistung im Ausland)', kind: 'base' },
    { box: '225', label: 'Übertragung im Meldeverfahren (Art. 38)', kind: 'manual' },
    { box: '230', label: 'Von der Steuer ausgenommene Inlandleistungen (Art. 21), ohne Option', kind: 'manual' },
    { box: '235', label: 'Entgeltsminderungen', kind: 'manual' },
    { box: '280', label: 'Diverses', kind: 'manual' },
    { box: '289', label: 'Total Abzüge (Ziffern 220–280)', kind: 'computed', formula: DEDUCTIONS },
    {
      box: '299',
      label: 'Steuerbarer Gesamtumsatz (Ziffer 200 abzüglich Ziffer 289)',
      kind: 'computed',
      formula: SUPPLIES,
    },
    { box: '302', label: 'Normalsatz 7,7 % (bis 31.12.2023) – Leistungen', kind: 'manual' },
    { box: '302T', label: 'Normalsatz 7,7 % – Steuer', kind: 'manual' },
    { box: '303', label: 'Normalsatz 8,1 % (ab 1.1.2024) – Leistungen', kind: 'base' },
    { box: '303T', label: 'Normalsatz 8,1 % – Steuer', kind: 'tax' },
    { box: '312', label: 'Reduzierter Satz 2,5 % (bis 31.12.2023) – Leistungen', kind: 'manual' },
    { box: '312T', label: 'Reduzierter Satz 2,5 % – Steuer', kind: 'manual' },
    { box: '313', label: 'Reduzierter Satz 2,6 % (ab 1.1.2024) – Leistungen', kind: 'base' },
    { box: '313T', label: 'Reduzierter Satz 2,6 % – Steuer', kind: 'tax' },
    { box: '342', label: 'Beherbergungssatz 3,7 % (bis 31.12.2023) – Leistungen', kind: 'manual' },
    { box: '342T', label: 'Beherbergungssatz 3,7 % – Steuer', kind: 'manual' },
    { box: '343', label: 'Beherbergungssatz 3,8 % (ab 1.1.2024) – Leistungen', kind: 'base' },
    { box: '343T', label: 'Beherbergungssatz 3,8 % – Steuer', kind: 'tax' },
    { box: '382', label: 'Bezugsteuer (bis 31.12.2023) – Entgelte', kind: 'manual' },
    { box: '382T', label: 'Bezugsteuer (bis 31.12.2023) – Steuer', kind: 'manual' },
    { box: '383', label: 'Bezugsteuer (ab 1.1.2024) – Entgelte', kind: 'base' },
    { box: '383T', label: 'Bezugsteuer (ab 1.1.2024) – Steuer', kind: 'tax' },
    { box: '399', label: 'Total geschuldete Steuer', kind: 'computed', formula: OUTPUT_TAX },
    { box: '400', label: 'Vorsteuer auf Material- und Dienstleistungsaufwand', kind: 'tax' },
    { box: '405', label: 'Vorsteuer auf Investitionen und übrigem Betriebsaufwand', kind: 'manual' },
    { box: '410', label: 'Einlageentsteuerung (Art. 32)', kind: 'manual' },
    { box: '415', label: 'Vorsteuerkorrekturen: gemischte Verwendung, Eigenverbrauch', kind: 'manual' },
    { box: '420', label: 'Vorsteuerkürzungen: Nicht-Entgelte (Art. 33 Abs. 2)', kind: 'manual' },
    { box: '479', label: 'Total Vorsteuer', kind: 'computed', formula: INPUT_TAX },
    {
      box: '500',
      label: 'Zu bezahlender Betrag',
      kind: 'computed',
      formula: `${OUTPUT_TAX} - 400 - 405 - 410 + 415 + 420`,
    },
    {
      box: '510',
      label: 'Guthaben der steuerpflichtigen Person',
      kind: 'computed',
      formula: `${INPUT_TAX} - ${OUTPUT_TAX.replace(/ \+ /g, ' - ')}`,
    },
  ],
  resultBox: '500',
  filingChannel: 'ESTV-Portal (MWST-Abrechnung online)',
  filingUrl: 'https://estvportal.estv.admin.ch',
  dueRule: '60 days after the end of the period (Art. 71 MWSTG)',
};

export const FINAL: VatReturnDefinition = {
  ...MWST,
  key: 'CH-MWST-FINAL',
  name: 'Finalisierung der MWST-Abrechnungen (Jahresabstimmung)',
  kind: 'annual',
  periods: ['year'],
  dueRule:
    'Corrections in the return of the period containing the 180th day after fiscal year end (Art. 72 MWSTG), i.e. ' +
    'at the latest 240 days after the end of the fiscal year',
};
