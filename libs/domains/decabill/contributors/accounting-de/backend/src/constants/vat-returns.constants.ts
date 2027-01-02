import { type VatReturnDefinition } from '@forepath/decabill/backend/util-contributor-host';

export const USTVA: VatReturnDefinition = {
  key: 'DE-USTVA',
  name: 'Umsatzsteuer-Voranmeldung',
  kind: 'periodic',
  periods: ['month', 'quarter'],
  boxes: [
    { box: '81', label: 'Steuerpflichtige Umsätze 19 % (Bemessungsgrundlage)', kind: 'base', roundDown: true },
    { box: '81T', label: 'Steuer auf Kz 81', kind: 'tax' },
    { box: '86', label: 'Steuerpflichtige Umsätze 7 % (Bemessungsgrundlage)', kind: 'base', roundDown: true },
    { box: '86T', label: 'Steuer auf Kz 86', kind: 'tax' },
    { box: '35', label: 'Umsätze zu anderen Steuersätzen (Bemessungsgrundlage)', kind: 'base', roundDown: true },
    { box: '36', label: 'Steuer auf Kz 35', kind: 'tax' },
    { box: '41', label: 'Innergemeinschaftliche Lieferungen an Abnehmer mit USt-IdNr.', kind: 'base', roundDown: true },
    { box: '43', label: 'Weitere steuerfreie Umsätze mit Vorsteuerabzug', kind: 'base', roundDown: true },
    { box: '48', label: 'Steuerfreie Umsätze ohne Vorsteuerabzug', kind: 'base', roundDown: true },
    {
      box: '21',
      label: 'Nicht steuerbare sonstige Leistungen EU (§ 18b, Leistungsempfänger schuldet die Steuer)',
      kind: 'base',
      roundDown: true,
    },
    {
      box: '45',
      label: 'Übrige nicht steuerbare Umsätze (Leistungsort nicht im Inland)',
      kind: 'base',
      roundDown: true,
    },
    {
      box: '46',
      label: 'Sonstige Leistungen eines im übrigen Gemeinschaftsgebiet ansässigen Unternehmers (§ 13b)',
      kind: 'base',
      roundDown: true,
    },
    { box: '47', label: 'Steuer auf Kz 46', kind: 'tax' },
    { box: '84', label: 'Andere Leistungen (§ 13b Abs. 2 Nr. 1, 2, 4–12)', kind: 'base', roundDown: true },
    { box: '85', label: 'Steuer auf Kz 84', kind: 'tax' },
    { box: '66', label: 'Vorsteuerbeträge aus Rechnungen von anderen Unternehmern', kind: 'tax' },
    { box: '61', label: 'Vorsteuer aus innergemeinschaftlichem Erwerb', kind: 'tax' },
    { box: '62', label: 'Entstandene Einfuhrumsatzsteuer', kind: 'tax' },
    { box: '67', label: 'Vorsteuerbeträge aus Leistungen im Sinne des § 13b UStG', kind: 'tax' },
    { box: '39', label: 'Abzug der festgesetzten Sondervorauszahlung (nur Dezember / 4. Quartal)', kind: 'manual' },
    {
      box: '83',
      label: 'Verbleibende Umsatzsteuer-Vorauszahlung / Überschuss',
      kind: 'computed',
      formula: '81T + 86T + 36 + 47 + 85 - 66 - 61 - 62 - 67 - 39',
    },
  ],
  resultBox: '83',
  filingChannel: 'ELSTER (Mein ELSTER or tax advisor via DATEV)',
  filingUrl: 'https://www.elster.de',
  dueRule: '10th day after the period (one month later with Dauerfristverlängerung)',
};

export const USTVA_ANNUAL: VatReturnDefinition = {
  ...USTVA,
  key: 'DE-UST-ANNUAL',
  name: 'Umsatzsteuererklärung (Jahreserklärung)',
  kind: 'annual',
  periods: ['year'],
  // No Sondervorauszahlung deduction in the annual return.
  boxes: USTVA.boxes
    .filter((b) => b.box !== '39')
    .map((b) =>
      b.box === '83'
        ? {
            ...b,
            label: 'Verbleibende Umsatzsteuer / Überschuss',
            formula: '81T + 86T + 36 + 47 + 85 - 66 - 61 - 62 - 67',
          }
        : b,
    ),
  dueRule: '31 July of the following year (later when filed by a tax advisor)',
};

export const ZM: VatReturnDefinition = {
  key: 'DE-ZM',
  name: 'Zusammenfassende Meldung',
  kind: 'ec_sales_list',
  periods: ['month', 'quarter'],
  boxes: [],
  filingChannel: 'BZSt Online-Portal / ELSTER',
  filingUrl: 'https://www.elster.de',
  dueRule: '25th day after the period',
};

export const OSS: VatReturnDefinition = {
  key: 'EU-OSS',
  name: 'OSS-Meldung (EU-Regelung)',
  kind: 'oss',
  periods: ['quarter'],
  boxes: [],
  filingChannel: 'BZSt Online-Portal (form or CSV upload)',
  filingUrl: 'https://www.bzst.de',
  dueRule: 'End of the month after the quarter; payment must arrive by the same date',
};
