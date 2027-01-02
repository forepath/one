import { type StatementLayout } from '@forepath/decabill/backend/util-contributor-host';

export const BALANCE_SHEET: StatementLayout = {
  key: 'IT-CEE-2424',
  name: 'Stato patrimoniale (art. 2424 c.c.)',
  kind: 'balance_sheet',
  assets: [
    { code: 'BS.A', label: 'A) Crediti verso soci per versamenti ancora dovuti' },
    {
      code: 'BS.B',
      label: 'B) Immobilizzazioni',
      children: [
        { code: 'BS.B.I', label: 'I. Immobilizzazioni immateriali' },
        { code: 'BS.B.II', label: 'II. Immobilizzazioni materiali' },
        { code: 'BS.B.III', label: 'III. Immobilizzazioni finanziarie' },
      ],
    },
    {
      code: 'BS.C',
      label: 'C) Attivo circolante',
      children: [
        { code: 'BS.C.I', label: 'I. Rimanenze' },
        {
          code: 'BS.C.II',
          label: 'II. Crediti',
          children: [
            { code: 'BS.C.II.1', label: '1) verso clienti' },
            { code: 'BS.C.II.5bis', label: '5-bis) crediti tributari' },
            { code: 'BS.C.II.5quater', label: '5-quater) verso altri' },
          ],
        },
        { code: 'BS.C.III', label: 'III. Attività finanziarie che non costituiscono immobilizzazioni' },
        {
          code: 'BS.C.IV',
          label: 'IV. Disponibilità liquide',
          children: [
            { code: 'BS.C.IV.1', label: '1) depositi bancari e postali' },
            { code: 'BS.C.IV.3', label: '3) danaro e valori in cassa' },
          ],
        },
      ],
    },
    { code: 'BS.D', label: 'D) Ratei e risconti' },
  ],
  equityAndLiabilities: [
    {
      code: 'BS.P.A',
      label: 'A) Patrimonio netto',
      children: [
        { code: 'BS.P.A.I', label: 'I. Capitale' },
        { code: 'BS.P.A.VIII', label: 'VIII. Utili (perdite) portati a nuovo' },
        { code: 'BS.P.A.IX', label: 'IX. Utile (perdita) dell’esercizio' },
        { code: 'BS.P.A.T', label: 'Conto del titolare (ditte individuali)' },
      ],
    },
    { code: 'BS.P.B', label: 'B) Fondi per rischi e oneri' },
    { code: 'BS.P.C', label: 'C) Trattamento di fine rapporto di lavoro subordinato' },
    {
      code: 'BS.P.D',
      label: 'D) Debiti',
      children: [
        { code: 'BS.P.D.6', label: '6) acconti' },
        { code: 'BS.P.D.7', label: '7) debiti verso fornitori' },
        { code: 'BS.P.D.12', label: '12) debiti tributari' },
        { code: 'BS.P.D.14', label: '14) altri debiti' },
      ],
    },
    { code: 'BS.P.E', label: 'E) Ratei e risconti' },
  ],
  resultPosition: 'BS.P.A.IX',
};

export const PROFIT_AND_LOSS: StatementLayout = {
  key: 'IT-CEE-2425',
  name: 'Conto economico (art. 2425 c.c.)',
  kind: 'profit_and_loss',
  lines: [
    {
      code: 'PL.A',
      label: 'A) Valore della produzione',
      sign: 1,
      children: [
        { code: 'PL.A1', label: '1) ricavi delle vendite e delle prestazioni', sign: 1 },
        { code: 'PL.A5', label: '5) altri ricavi e proventi', sign: 1 },
      ],
    },
    {
      code: 'PL.B',
      label: 'B) Costi della produzione',
      sign: -1,
      children: [
        { code: 'PL.B6', label: '6) per materie prime, sussidiarie, di consumo e di merci', sign: -1 },
        { code: 'PL.B7', label: '7) per servizi', sign: -1 },
        { code: 'PL.B8', label: '8) per godimento di beni di terzi', sign: -1 },
        { code: 'PL.B9', label: '9) per il personale', sign: -1 },
        { code: 'PL.B10b', label: '10 b) ammortamento delle immobilizzazioni materiali', sign: -1 },
        { code: 'PL.B10d', label: '10 d) svalutazione dei crediti dell’attivo circolante', sign: -1 },
        {
          code: 'PL.B11',
          label: '11) variazioni delle rimanenze di materie prime, sussidiarie, di consumo e merci',
          sign: -1,
        },
        { code: 'PL.B14', label: '14) oneri diversi di gestione', sign: -1 },
      ],
    },
    {
      code: 'PL.C',
      label: 'C) Proventi e oneri finanziari',
      sign: 1,
      children: [
        { code: 'PL.C16', label: '16) altri proventi finanziari', sign: 1 },
        { code: 'PL.C17', label: '17) interessi e altri oneri finanziari', sign: -1 },
        { code: 'PL.C17bis', label: '17-bis) utili e perdite su cambi', sign: 1 },
      ],
    },
    { code: 'PL.20', label: '20) Imposte sul reddito dell’esercizio', sign: -1 },
  ],
};

export const CASH_BASIS: StatementLayout = {
  key: 'IT-SEMPLIFICATA',
  name: 'Contabilità semplificata (regime di cassa, art. 66 TUIR)',
  kind: 'cash_basis',
  lines: [
    {
      code: 'SEMP.R',
      label: 'Componenti positivi',
      sign: 1,
      children: [
        { code: 'SEMP.R.ricavi', label: 'Ricavi incassati', sign: 1 },
        { code: 'SEMP.R.altri', label: 'Altri proventi', sign: 1 },
      ],
    },
    {
      code: 'SEMP.C',
      label: 'Componenti negativi',
      sign: -1,
      children: [
        { code: 'SEMP.C.merci', label: 'Acquisti di merci', sign: -1 },
        { code: 'SEMP.C.servizi', label: 'Costi per servizi', sign: -1 },
        { code: 'SEMP.C.amm', label: 'Quote di ammortamento', sign: -1 },
        { code: 'SEMP.C.altri', label: 'Altri componenti negativi', sign: -1 },
      ],
    },
  ],
};
