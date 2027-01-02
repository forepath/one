import { type StatementLayout } from '@forepath/decabill/backend/util-contributor-host';

export const BALANCE_SHEET: StatementLayout = {
  key: 'BE-ABREGE-BILAN',
  name: 'Bilan (schéma abrégé)',
  kind: 'balance_sheet',
  // Labels follow the BNB models for companies under the CSA (rubric codes in brackets); the position ids keep the
  // former roman-numeral scheme.
  assets: [
    { code: 'BS.I', label: 'Frais d’établissement (20)' },
    {
      code: 'BS.AI',
      label: 'Actifs immobilisés (21/28)',
      children: [
        { code: 'BS.II', label: 'Immobilisations incorporelles (21)' },
        { code: 'BS.III', label: 'Immobilisations corporelles (22/27)' },
        { code: 'BS.IV', label: 'Immobilisations financières (28)' },
      ],
    },
    {
      code: 'BS.AC',
      label: 'Actifs circulants (29/58)',
      children: [
        { code: 'BS.V', label: 'Créances à plus d’un an (29)' },
        { code: 'BS.VI', label: 'Stocks et commandes en cours d’exécution (3)' },
        {
          code: 'BS.VII',
          label: 'Créances à un an au plus (40/41)',
          children: [
            { code: 'BS.VII.A', label: 'Créances commerciales (40)' },
            { code: 'BS.VII.B', label: 'Autres créances (41)' },
          ],
        },
        { code: 'BS.VIII', label: 'Placements de trésorerie (50/53)' },
        { code: 'BS.IX', label: 'Valeurs disponibles (54/58)' },
        { code: 'BS.X', label: 'Comptes de régularisation (490/1)' },
      ],
    },
  ],
  equityAndLiabilities: [
    {
      code: 'BS.P.CP',
      label: 'Capitaux propres (10/15)',
      children: [
        { code: 'BS.P.I', label: 'Apport / Capital (10/11)' },
        { code: 'BS.P.III', label: 'Réserves (13)' },
        { code: 'BS.P.IV', label: 'Bénéfice (Perte) reporté(e) (14)' },
        { code: 'BS.P.EXP', label: 'Compte de l’exploitant (personnes physiques)' },
      ],
    },
    { code: 'BS.P.VII', label: 'Provisions et impôts différés (16)' },
    { code: 'BS.P.VIII', label: 'Dettes à plus d’un an (17)' },
    {
      code: 'BS.P.IX',
      label: 'Dettes à un an au plus (42/48)',
      children: [
        { code: 'BS.P.IX.C', label: 'Dettes commerciales (44)' },
        { code: 'BS.P.IX.D', label: 'Acomptes reçus sur commandes (46)' },
        { code: 'BS.P.IX.E', label: 'Dettes fiscales, salariales et sociales (45)' },
        { code: 'BS.P.IX.F', label: 'Autres dettes (47/48)' },
      ],
    },
    { code: 'BS.P.X', label: 'Comptes de régularisation (492/3)' },
  ],
  resultPosition: 'BS.P.IV',
};

export const PROFIT_AND_LOSS: StatementLayout = {
  key: 'BE-ABREGE-CR',
  name: 'Compte de résultats (schéma abrégé)',
  kind: 'profit_and_loss',
  lines: [
    { code: 'PL.70', label: 'Chiffre d’affaires (70)', sign: 1 },
    { code: 'PL.74', label: 'Autres produits d’exploitation (74)', sign: 1 },
    { code: 'PL.60', label: 'Approvisionnements et marchandises (60)', sign: -1 },
    { code: 'PL.61', label: 'Services et biens divers (61)', sign: -1 },
    { code: 'PL.62', label: 'Rémunérations, charges sociales et pensions (62)', sign: -1 },
    { code: 'PL.630', label: 'Amortissements et réductions de valeur sur immobilisations (630)', sign: -1 },
    { code: 'PL.631', label: 'Réductions de valeur sur stocks et créances commerciales (631/4)', sign: -1 },
    { code: 'PL.640', label: 'Autres charges d’exploitation (640/8)', sign: -1 },
    { code: 'PL.75', label: 'Produits financiers récurrents (75)', sign: 1 },
    { code: 'PL.65', label: 'Charges financières récurrentes (65)', sign: -1 },
    { code: 'PL.76', label: 'Produits non récurrents (76)', sign: 1 },
    { code: 'PL.66', label: 'Charges non récurrentes (66)', sign: -1 },
    { code: 'PL.67', label: 'Impôts sur le résultat (67/77)', sign: -1 },
  ],
};
