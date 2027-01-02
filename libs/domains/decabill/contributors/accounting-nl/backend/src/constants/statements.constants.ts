import { type StatementLayout } from '@forepath/decabill/backend/util-contributor-host';

export const BALANCE_SHEET: StatementLayout = {
  key: 'NL-BW2-BALANS',
  name: 'Balans (BW2 Titel 9, Besluit modellen jaarrekening – model A)',
  kind: 'balance_sheet',
  assets: [
    {
      code: 'BS.VA',
      label: 'Vaste activa',
      children: [
        { code: 'BS.VA.imm', label: 'Immateriële vaste activa' },
        { code: 'BS.VA.mat', label: 'Materiële vaste activa' },
        { code: 'BS.VA.fin', label: 'Financiële vaste activa' },
      ],
    },
    {
      code: 'BS.VL',
      label: 'Vlottende activa',
      children: [
        { code: 'BS.VL.voorraden', label: 'Voorraden' },
        { code: 'BS.VL.deb', label: 'Vorderingen op handelsdebiteuren' },
        { code: 'BS.VL.ovv', label: 'Overige vorderingen en overlopende activa' },
        { code: 'BS.VL.eff', label: 'Effecten' },
        { code: 'BS.VL.liq', label: 'Liquide middelen' },
      ],
    },
  ],
  equityAndLiabilities: [
    {
      code: 'BS.EV',
      label: 'Eigen vermogen',
      children: [
        { code: 'BS.EV.kap', label: 'Gestort en opgevraagd kapitaal' },
        { code: 'BS.EV.ovr', label: 'Overige reserves' },
        { code: 'BS.EV.res', label: 'Onverdeeld resultaat' },
        { code: 'BS.EV.prive', label: 'Privé (eenmanszaak / vennootschap onder firma)' },
      ],
    },
    { code: 'BS.VZ', label: 'Voorzieningen' },
    { code: 'BS.LS', label: 'Langlopende schulden' },
    {
      code: 'BS.KS',
      label: 'Kortlopende schulden',
      children: [
        { code: 'BS.KS.lev', label: 'Schulden aan leveranciers en handelskredieten' },
        { code: 'BS.KS.voo', label: 'Ontvangen vooruitbetalingen op bestellingen' },
        { code: 'BS.KS.bel', label: 'Belastingen en premies sociale verzekeringen' },
        { code: 'BS.KS.ov', label: 'Overige schulden en overlopende passiva' },
      ],
    },
  ],
  resultPosition: 'BS.EV.res',
};

export const PROFIT_AND_LOSS: StatementLayout = {
  key: 'NL-BW2-WV',
  name: 'Winst-en-verliesrekening (categoriale indeling, art. 2:377 lid 3 BW – model E)',
  kind: 'profit_and_loss',
  lines: [
    { code: 'PL.omzet', label: 'Netto-omzet', sign: 1 },
    { code: 'PL.overig', label: 'Overige bedrijfsopbrengsten', sign: 1 },
    { code: 'PL.kostprijs', label: 'Kosten van grond- en hulpstoffen / inkoopwaarde van de omzet', sign: -1 },
    { code: 'PL.uitbesteed', label: 'Kosten uitbesteed werk en andere externe kosten', sign: -1 },
    { code: 'PL.lonen', label: 'Lonen, salarissen en sociale lasten', sign: -1 },
    { code: 'PL.afschr', label: 'Afschrijvingen op immateriële en materiële vaste activa', sign: -1 },
    { code: 'PL.ovbk', label: 'Overige bedrijfskosten', sign: -1 },
    { code: 'PL.finb', label: 'Rentebaten en soortgelijke opbrengsten', sign: 1 },
    { code: 'PL.finl', label: 'Rentelasten en soortgelijke kosten', sign: -1 },
    { code: 'PL.bel', label: 'Belastingen over de winst', sign: -1 },
  ],
};
