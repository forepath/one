import { type StatementLayout } from '@forepath/decabill/backend/util-contributor-host';

export const BALANCE_SHEET: StatementLayout = {
  key: 'AT-UGB-224',
  name: 'Bilanz (§ 224 UGB)',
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
            { code: 'BS.B.II.4', label: '4. Sonstige Forderungen und Vermögensgegenstände' },
          ],
        },
        { code: 'BS.B.III', label: 'III. Wertpapiere und Anteile' },
        { code: 'BS.B.IV', label: 'IV. Kassenbestand, Schecks, Guthaben bei Kreditinstituten' },
      ],
    },
    { code: 'BS.C', label: 'C. Rechnungsabgrenzungsposten' },
  ],
  equityAndLiabilities: [
    {
      code: 'BS.P.A',
      label: 'A. Eigenkapital',
      children: [
        { code: 'BS.P.A.I', label: 'I. Eingefordertes Nennkapital / Kapital' },
        { code: 'BS.P.A.IV', label: 'IV. Bilanzgewinn (Bilanzverlust), davon Gewinnvortrag' },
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
  resultPosition: 'BS.P.A.IV',
};

export const PROFIT_AND_LOSS: StatementLayout = {
  key: 'AT-UGB-231-2',
  name: 'Gewinn- und Verlustrechnung (§ 231 Abs. 2 UGB, Gesamtkostenverfahren)',
  kind: 'profit_and_loss',
  lines: [
    { code: 'PL.1', label: '1. Umsatzerlöse', sign: 1 },
    { code: 'PL.2', label: '2. Veränderung des Bestands an fertigen und unfertigen Erzeugnissen', sign: 1 },
    {
      code: 'PL.4',
      label: '4. Sonstige betriebliche Erträge',
      sign: 1,
      children: [
        {
          code: 'PL.4a',
          label: 'a) Erträge aus dem Abgang vom und der Zuschreibung zum Anlagevermögen mit Ausnahme der Finanzanlagen',
          sign: 1,
        },
        { code: 'PL.4c', label: 'c) Übrige', sign: 1 },
      ],
    },
    {
      code: 'PL.5',
      label: '5. Aufwendungen für Material und sonstige bezogene Herstellungsleistungen',
      sign: -1,
      children: [
        { code: 'PL.5a', label: 'a) Materialaufwand', sign: -1 },
        { code: 'PL.5b', label: 'b) Aufwendungen für bezogene Leistungen', sign: -1 },
      ],
    },
    { code: 'PL.6', label: '6. Personalaufwand', sign: -1 },
    { code: 'PL.7', label: '7. Abschreibungen', sign: -1 },
    {
      code: 'PL.8',
      label: '8. Sonstige betriebliche Aufwendungen',
      sign: -1,
      children: [
        { code: 'PL.8a', label: 'a) Steuern, soweit sie nicht unter Z 18 fallen', sign: -1 },
        { code: 'PL.8b', label: 'b) Übrige', sign: -1 },
      ],
    },
    { code: 'PL.12', label: '12. Sonstige Zinsen und ähnliche Erträge', sign: 1 },
    { code: 'PL.15', label: '15. Zinsen und ähnliche Aufwendungen', sign: -1 },
    { code: 'PL.18', label: '18. Steuern vom Einkommen und vom Ertrag', sign: -1 },
  ],
};

export const CASH_BASIS: StatementLayout = {
  key: 'AT-EAR',
  name: 'Einnahmen-Ausgaben-Rechnung (§ 4 Abs. 3 EStG)',
  kind: 'cash_basis',
  lines: [
    {
      code: 'EAR.E',
      label: 'Betriebseinnahmen',
      sign: 1,
      children: [
        { code: 'EAR.E.erl', label: 'Erlöse (Waren- und Leistungserlöse)', sign: 1 },
        { code: 'EAR.E.sonst', label: 'Übrige Erträge', sign: 1 },
        { code: 'EAR.E.ust', label: 'Vereinnahmte Umsatzsteuer (Bruttomethode)', sign: 1 },
      ],
    },
    {
      code: 'EAR.A',
      label: 'Betriebsausgaben',
      sign: -1,
      children: [
        { code: 'EAR.A.waren', label: 'Waren, Rohstoffe, Hilfsstoffe', sign: -1 },
        { code: 'EAR.A.fremd', label: 'Fremdpersonal und Fremdleistungen', sign: -1 },
        { code: 'EAR.A.afa', label: 'Abschreibungen (AfA, geringwertige Wirtschaftsgüter)', sign: -1 },
        { code: 'EAR.A.sonst', label: 'Übrige Betriebsausgaben', sign: -1 },
        { code: 'EAR.A.vst', label: 'Bezahlte Vorsteuer (Bruttomethode)', sign: -1 },
        { code: 'EAR.A.ust', label: 'An das Finanzamt bezahlte Umsatzsteuer (Bruttomethode)', sign: -1 },
      ],
    },
  ],
};
