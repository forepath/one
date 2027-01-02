import { type StatementLayout } from '@forepath/decabill/backend/util-contributor-host';

export const BALANCE_SHEET: StatementLayout = {
  key: 'DE-HGB-266',
  name: 'Bilanz (§ 266 HGB)',
  kind: 'balance_sheet',
  assets: [
    {
      code: 'BS.A',
      label: 'A. Anlagevermögen',
      children: [
        { code: 'BS.A.I', label: 'I. Immaterielle Vermögensgegenstände' },
        { code: 'BS.A.II', label: 'II. Sachanlagen' },
        { code: 'BS.A.III', label: 'III. Finanzanlagen' },
      ],
    },
    {
      code: 'BS.B',
      label: 'B. Umlaufvermögen',
      children: [
        { code: 'BS.B.I', label: 'I. Vorräte' },
        {
          code: 'BS.B.II',
          label: 'II. Forderungen und sonstige Vermögensgegenstände',
          children: [
            { code: 'BS.B.II.1', label: '1. Forderungen aus Lieferungen und Leistungen' },
            { code: 'BS.B.II.4', label: '4. Sonstige Vermögensgegenstände' },
          ],
        },
        { code: 'BS.B.III', label: 'III. Wertpapiere' },
        { code: 'BS.B.IV', label: 'IV. Kassenbestand, Guthaben bei Kreditinstituten' },
      ],
    },
    { code: 'BS.C', label: 'C. Rechnungsabgrenzungsposten' },
  ],
  equityAndLiabilities: [
    {
      code: 'BS.P.A',
      label: 'A. Eigenkapital',
      children: [
        { code: 'BS.P.A.I', label: 'I. Gezeichnetes Kapital' },
        { code: 'BS.P.A.IV', label: 'IV. Gewinnvortrag / Verlustvortrag' },
        { code: 'BS.P.A.V', label: 'V. Jahresüberschuss / Jahresfehlbetrag' },
        { code: 'BS.P.A.P', label: 'Privatkonten (Einzelunternehmen / Personengesellschaften)' },
      ],
    },
    { code: 'BS.P.B', label: 'B. Rückstellungen' },
    {
      code: 'BS.P.C',
      label: 'C. Verbindlichkeiten',
      children: [
        { code: 'BS.P.C.3', label: '3. Erhaltene Anzahlungen auf Bestellungen' },
        { code: 'BS.P.C.4', label: '4. Verbindlichkeiten aus Lieferungen und Leistungen' },
        { code: 'BS.P.C.8', label: '8. Sonstige Verbindlichkeiten (davon aus Steuern)' },
      ],
    },
    { code: 'BS.P.D', label: 'D. Rechnungsabgrenzungsposten' },
  ],
  resultPosition: 'BS.P.A.V',
};

export const PROFIT_AND_LOSS: StatementLayout = {
  key: 'DE-HGB-275-2',
  name: 'Gewinn- und Verlustrechnung (§ 275 Abs. 2 HGB, Gesamtkostenverfahren)',
  kind: 'profit_and_loss',
  lines: [
    { code: 'PL.1', label: '1. Umsatzerlöse', sign: 1 },
    { code: 'PL.2', label: '2. Bestandsveränderungen', sign: 1 },
    { code: 'PL.4', label: '4. Sonstige betriebliche Erträge', sign: 1 },
    {
      code: 'PL.5',
      label: '5. Materialaufwand',
      sign: -1,
      children: [
        {
          code: 'PL.5a',
          label: 'a) Aufwendungen für Roh-, Hilfs- und Betriebsstoffe und für bezogene Waren',
          sign: -1,
        },
        { code: 'PL.5b', label: 'b) Aufwendungen für bezogene Leistungen', sign: -1 },
      ],
    },
    { code: 'PL.6', label: '6. Personalaufwand', sign: -1 },
    { code: 'PL.7', label: '7. Abschreibungen', sign: -1 },
    { code: 'PL.8', label: '8. Sonstige betriebliche Aufwendungen', sign: -1 },
    { code: 'PL.11', label: '11. Sonstige Zinsen und ähnliche Erträge', sign: 1 },
    { code: 'PL.13', label: '13. Zinsen und ähnliche Aufwendungen', sign: -1 },
    { code: 'PL.14', label: '14. Steuern vom Einkommen und vom Ertrag', sign: -1 },
    { code: 'PL.16', label: '16. Sonstige Steuern', sign: -1 },
  ],
};

export const CASH_BASIS: StatementLayout = {
  key: 'DE-EUER',
  name: 'Einnahmenüberschussrechnung (§ 4 Abs. 3 EStG, Anlage EÜR)',
  kind: 'cash_basis',
  lines: [
    {
      code: 'EUR.E',
      label: 'Betriebseinnahmen',
      sign: 1,
      children: [
        { code: 'EUR.E.umsatz', label: 'Umsatzsteuerpflichtige Betriebseinnahmen', sign: 1 },
        { code: 'EUR.E.frei', label: 'Umsatzsteuerfreie, nicht steuerbare Betriebseinnahmen', sign: 1 },
        { code: 'EUR.E.ust', label: 'Vereinnahmte Umsatzsteuer', sign: 1 },
        { code: 'EUR.E.sonst', label: 'Sonstige Betriebseinnahmen', sign: 1 },
      ],
    },
    {
      code: 'EUR.A',
      label: 'Betriebsausgaben',
      sign: -1,
      children: [
        { code: 'EUR.A.waren', label: 'Waren, Roh- und Hilfsstoffe', sign: -1 },
        { code: 'EUR.A.fremd', label: 'Bezogene Fremdleistungen', sign: -1 },
        { code: 'EUR.A.afa', label: 'Absetzung für Abnutzung (AfA)', sign: -1 },
        { code: 'EUR.A.gwg', label: 'Geringwertige Wirtschaftsgüter / Sammelposten', sign: -1 },
        { code: 'EUR.A.sonst', label: 'Übrige Betriebsausgaben', sign: -1 },
        { code: 'EUR.A.vst', label: 'Gezahlte Vorsteuerbeträge', sign: -1 },
        { code: 'EUR.A.ust', label: 'An das Finanzamt gezahlte Umsatzsteuer', sign: -1 },
      ],
    },
  ],
};
