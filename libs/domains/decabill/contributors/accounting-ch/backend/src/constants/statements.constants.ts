import { type StatementLayout } from '@forepath/decabill/backend/util-contributor-host';

export const BALANCE_SHEET: StatementLayout = {
  key: 'CH-OR-959A',
  name: 'Bilanz (Art. 959a OR)',
  kind: 'balance_sheet',
  assets: [
    {
      code: 'BS.UV',
      label: '1. Umlaufvermögen',
      children: [
        { code: 'BS.UV.a', label: 'a. Flüssige Mittel und kurzfristig gehaltene Aktiven mit Börsenkurs' },
        { code: 'BS.UV.b', label: 'b. Forderungen aus Lieferungen und Leistungen' },
        { code: 'BS.UV.c', label: 'c. Übrige kurzfristige Forderungen' },
        { code: 'BS.UV.d', label: 'd. Vorräte und nicht fakturierte Dienstleistungen' },
        { code: 'BS.UV.e', label: 'e. Aktive Rechnungsabgrenzungen' },
      ],
    },
    {
      code: 'BS.AV',
      label: '2. Anlagevermögen',
      children: [
        { code: 'BS.AV.a', label: 'a. Finanzanlagen' },
        { code: 'BS.AV.b', label: 'b. Beteiligungen' },
        { code: 'BS.AV.c', label: 'c. Sachanlagen' },
        { code: 'BS.AV.d', label: 'd. Immaterielle Werte' },
        { code: 'BS.AV.e', label: 'e. Nicht einbezahltes Grund-, Gesellschafter- oder Stiftungskapital' },
      ],
    },
  ],
  equityAndLiabilities: [
    {
      code: 'BS.KFK',
      label: '1. Kurzfristiges Fremdkapital',
      children: [
        { code: 'BS.KFK.a', label: 'a. Verbindlichkeiten aus Lieferungen und Leistungen' },
        { code: 'BS.KFK.b', label: 'b. Kurzfristige verzinsliche Verbindlichkeiten' },
        { code: 'BS.KFK.c', label: 'c. Übrige kurzfristige Verbindlichkeiten' },
        { code: 'BS.KFK.d', label: 'd. Passive Rechnungsabgrenzungen' },
      ],
    },
    {
      code: 'BS.LFK',
      label: '2. Langfristiges Fremdkapital',
      children: [
        { code: 'BS.LFK.a', label: 'a. Langfristige verzinsliche Verbindlichkeiten' },
        { code: 'BS.LFK.b', label: 'b. Übrige langfristige Verbindlichkeiten' },
        { code: 'BS.LFK.c', label: 'c. Rückstellungen sowie vom Gesetz vorgesehene ähnliche Positionen' },
      ],
    },
    {
      code: 'BS.EK',
      label: '3. Eigenkapital',
      children: [
        { code: 'BS.EK.a', label: 'a. Grund-, Gesellschafter- oder Stiftungskapital' },
        { code: 'BS.EK.b', label: 'b. Gesetzliche Kapitalreserve' },
        { code: 'BS.EK.c', label: 'c. Gesetzliche Gewinnreserve' },
        { code: 'BS.EK.d', label: 'd. Freiwillige Gewinnreserven' },
        { code: 'BS.EK.e', label: 'e. Eigene Kapitalanteile (Minusposten)' },
        { code: 'BS.EK.f', label: 'f. Gewinnvortrag oder Verlustvortrag' },
        { code: 'BS.EK.g', label: 'g. Jahresgewinn oder Jahresverlust' },
        { code: 'BS.EK.P', label: 'Privatkonto (Einzelunternehmen / Personengesellschaften)' },
      ],
    },
  ],
  resultPosition: 'BS.EK.g',
};

export const PROFIT_AND_LOSS: StatementLayout = {
  key: 'CH-OR-959B',
  name: 'Erfolgsrechnung (Art. 959b Abs. 2 OR, Produktionserfolgsrechnung)',
  kind: 'profit_and_loss',
  lines: [
    { code: 'PL.1', label: '1. Nettoerlöse aus Lieferungen und Leistungen', sign: 1 },
    { code: 'PL.2', label: '2. Bestandesänderungen an unfertigen und fertigen Erzeugnissen', sign: 1 },
    { code: 'PL.3', label: '3. Materialaufwand', sign: -1 },
    { code: 'PL.4', label: '4. Personalaufwand', sign: -1 },
    { code: 'PL.5', label: '5. Übriger betrieblicher Aufwand', sign: -1 },
    { code: 'PL.6', label: '6. Abschreibungen und Wertberichtigungen auf Positionen des Anlagevermögens', sign: -1 },
    { code: 'PL.7a', label: '7. Finanzertrag', sign: 1 },
    { code: 'PL.7b', label: '7. Finanzaufwand', sign: -1 },
    { code: 'PL.8', label: '8. Betriebsfremder Aufwand und betriebsfremder Ertrag', sign: 1 },
    { code: 'PL.9', label: '9. Ausserordentlicher, einmaliger oder periodenfremder Aufwand und Ertrag', sign: 1 },
    { code: 'PL.10', label: '10. Direkte Steuern', sign: -1 },
  ],
};
