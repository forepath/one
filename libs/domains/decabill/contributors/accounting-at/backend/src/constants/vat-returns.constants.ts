import { type VatReturnDefinition } from '@forepath/decabill/backend/util-contributor-host';

export const UVA: VatReturnDefinition = {
  key: 'AT-UVA',
  name: 'Umsatzsteuervoranmeldung (U 30)',
  kind: 'periodic',
  periods: ['month', 'quarter'],
  boxes: [
    {
      box: '000',
      label: 'Gesamtbetrag der Bemessungsgrundlagen für Lieferungen und sonstige Leistungen',
      kind: 'computed',
      formula: '022 + 029 + 006 + 124 + 011 + 017 + 021 - 001',
    },
    { box: '001', label: 'Zuzüglich Eigenverbrauch (§ 1 Abs. 1 Z 2, § 3 Abs. 2 und § 3a Abs. 1a)', kind: 'manual' },
    {
      box: '021',
      label:
        'Abzüglich Umsätze, für die die Steuerschuld auf den Leistungsempfänger übergeht (§ 19 Abs. 1 zweiter Satz, 1a–1e)',
      kind: 'manual',
    },
    { box: '011', label: 'Steuerfrei mit Vorsteuerabzug: Ausfuhrlieferungen (§ 6 Abs. 1 Z 1 iVm § 7)', kind: 'base' },
    {
      box: '017',
      label: 'Steuerfrei mit Vorsteuerabzug: Innergemeinschaftliche Lieferungen (Art. 6 Abs. 1)',
      kind: 'base',
    },
    { box: '022', label: 'Zu versteuern mit 20 % (Bemessungsgrundlage)', kind: 'base' },
    { box: '022T', label: 'Steuer auf Kz 022', kind: 'tax' },
    { box: '029', label: 'Zu versteuern mit 10 % (Bemessungsgrundlage)', kind: 'base' },
    { box: '029T', label: 'Steuer auf Kz 029', kind: 'tax' },
    { box: '006', label: 'Zu versteuern mit 13 % (Bemessungsgrundlage)', kind: 'base' },
    { box: '006T', label: 'Steuer auf Kz 006', kind: 'tax' },
    { box: '124', label: 'Zu versteuern mit 4,9 % (Bemessungsgrundlage, ab 7/2026)', kind: 'base' },
    { box: '124T', label: 'Steuer auf Kz 124', kind: 'tax' },
    { box: '070', label: 'Gesamtbetrag der Bemessungsgrundlagen für innergemeinschaftliche Erwerbe', kind: 'manual' },
    {
      box: '072',
      label: 'Innergemeinschaftliche Erwerbe zu versteuern mit 20 % (Bemessungsgrundlage)',
      kind: 'manual',
    },
    { box: '072T', label: 'Steuer auf Kz 072', kind: 'manual' },
    {
      box: '073',
      label: 'Innergemeinschaftliche Erwerbe zu versteuern mit 10 % (Bemessungsgrundlage)',
      kind: 'manual',
    },
    { box: '073T', label: 'Steuer auf Kz 073', kind: 'manual' },
    { box: '057', label: 'Steuerschuld gemäß § 19 Abs. 1 zweiter Satz, Abs. 1c, 1e sowie Art. 25 Abs. 5', kind: 'tax' },
    { box: '060', label: 'Gesamtbetrag der Vorsteuern (ohne die gesondert anzuführenden Beträge)', kind: 'tax' },
    {
      box: '061',
      label: 'Vorsteuern betreffend die entrichtete Einfuhrumsatzsteuer (§ 12 Abs. 1 Z 2 lit. a)',
      kind: 'manual',
    },
    {
      box: '083',
      label:
        'Vorsteuern betreffend die geschuldete, auf dem Abgabenkonto verbuchte Einfuhrumsatzsteuer (§ 12 Abs. 1 Z 2 lit. b)',
      kind: 'manual',
    },
    { box: '065', label: 'Vorsteuern aus dem innergemeinschaftlichen Erwerb', kind: 'manual' },
    {
      box: '066',
      label: 'Vorsteuern betreffend die Steuerschuld gemäß § 19 Abs. 1 zweiter Satz, Abs. 1c, 1e sowie Art. 25 Abs. 5',
      kind: 'tax',
    },
    { box: '090', label: 'Sonstige Berichtigungen', kind: 'manual' },
    {
      box: '095',
      label: 'Vorauszahlung (+) / Überschuss (−)',
      kind: 'computed',
      formula: '022T + 029T + 006T + 124T + 057 + 072T + 073T - 060 - 061 - 083 - 065 - 066 + 090',
    },
  ],
  resultBox: '095',
  filingChannel: 'FinanzOnline',
  filingUrl: 'https://finanzonline.bmf.gv.at',
  dueRule: '15th day of the second month after the period',
};

export const U1: VatReturnDefinition = {
  ...UVA,
  key: 'AT-U1',
  name: 'Umsatzsteuererklärung (U 1)',
  kind: 'annual',
  periods: ['year'],
  dueRule: '30 April of the following year (30 June when filed electronically; later via tax advisor)',
};

export const ZM: VatReturnDefinition = {
  key: 'AT-ZM',
  name: 'Zusammenfassende Meldung (U 13)',
  kind: 'ec_sales_list',
  periods: ['month', 'quarter'],
  boxes: [],
  filingChannel: 'FinanzOnline',
  filingUrl: 'https://finanzonline.bmf.gv.at',
  dueRule: 'End of the month after the period (same period as the UVA)',
};

export const OSS: VatReturnDefinition = {
  key: 'EU-OSS',
  name: 'OSS-Erklärung (EU-Regelung)',
  kind: 'oss',
  periods: ['quarter'],
  boxes: [],
  filingChannel: 'FinanzOnline',
  filingUrl: 'https://finanzonline.bmf.gv.at',
  dueRule: 'End of the month after the quarter; payment must arrive by the same date',
};
