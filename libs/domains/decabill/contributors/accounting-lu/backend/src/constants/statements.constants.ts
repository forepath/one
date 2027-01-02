import { type StatementLayout } from '@forepath/decabill/backend/util-contributor-host';

export const BALANCE_SHEET: StatementLayout = {
  key: 'LU-LRCS-BILAN',
  name: 'Bilan (schéma complet, art. 34 loi modifiée du 19 décembre 2002)',
  kind: 'balance_sheet',
  assets: [
    {
      code: 'BS.C',
      label: 'C. Actif immobilisé',
      children: [
        { code: 'BS.C.I', label: 'I. Immobilisations incorporelles' },
        { code: 'BS.C.II', label: 'II. Immobilisations corporelles' },
        { code: 'BS.C.III', label: 'III. Immobilisations financières' },
      ],
    },
    {
      code: 'BS.D',
      label: 'D. Actif circulant',
      children: [
        { code: 'BS.D.I', label: 'I. Stocks' },
        {
          code: 'BS.D.II',
          label: 'II. Créances',
          children: [
            { code: 'BS.D.II.1', label: '1. Créances résultant de ventes et prestations de services' },
            { code: 'BS.D.II.4', label: '4. Autres créances' },
          ],
        },
        { code: 'BS.D.III', label: 'III. Valeurs mobilières' },
        { code: 'BS.D.IV', label: 'IV. Avoirs en banques, avoirs en compte de chèques postaux, chèques et en caisse' },
      ],
    },
    { code: 'BS.E', label: 'E. Comptes de régularisation' },
  ],
  equityAndLiabilities: [
    {
      code: 'BS.P.A',
      label: 'A. Capitaux propres',
      children: [
        { code: 'BS.P.A.I', label: 'I. Capital souscrit' },
        { code: 'BS.P.A.IV', label: 'IV. Réserves' },
        { code: 'BS.P.A.V', label: 'V. Résultats reportés' },
        { code: 'BS.P.A.VI', label: 'VI. Résultat de l’exercice' },
        { code: 'BS.P.A.EXP', label: 'Comptes de l’exploitant (PCN 106, présentés sous A.I)' },
      ],
    },
    { code: 'BS.P.B', label: 'B. Provisions' },
    {
      code: 'BS.P.C',
      label: 'C. Dettes',
      children: [
        { code: 'BS.P.C.3', label: '3. Acomptes reçus sur commandes' },
        { code: 'BS.P.C.4', label: '4. Dettes sur achats et prestations de services' },
        { code: 'BS.P.C.8a', label: '8. a) Dettes fiscales' },
        { code: 'BS.P.C.8c', label: '8. c) Autres dettes' },
      ],
    },
    { code: 'BS.P.D', label: 'D. Comptes de régularisation' },
  ],
  resultPosition: 'BS.P.A.VI',
};

export const PROFIT_AND_LOSS: StatementLayout = {
  key: 'LU-LRCS-CR',
  name: 'Compte de profits et pertes (présentation par nature, art. 46)',
  kind: 'profit_and_loss',
  lines: [
    { code: 'PL.1', label: '1. Chiffre d’affaires net', sign: 1 },
    { code: 'PL.2', label: '2. Variation du stock de produits finis et en cours de fabrication', sign: 1 },
    { code: 'PL.4', label: '4. Autres produits d’exploitation', sign: 1 },
    {
      code: 'PL.5',
      label: '5. Matières premières et consommables et autres charges externes',
      sign: -1,
      children: [
        { code: 'PL.5a', label: 'a) Matières premières et consommables', sign: -1 },
        { code: 'PL.5b', label: 'b) Autres charges externes', sign: -1 },
      ],
    },
    { code: 'PL.6', label: '6. Frais de personnel', sign: -1 },
    {
      code: 'PL.7a',
      label:
        '7. a) Corrections de valeur sur frais d’établissement et sur immobilisations corporelles et incorporelles',
      sign: -1,
    },
    { code: 'PL.8', label: '8. Autres charges d’exploitation', sign: -1 },
    { code: 'PL.11', label: '11. Autres intérêts et autres produits financiers', sign: 1 },
    { code: 'PL.14', label: '14. Intérêts et autres charges financières', sign: -1 },
    { code: 'PL.15', label: '15. Impôts sur le résultat', sign: -1 },
    { code: 'PL.17', label: '17. Autres impôts ne figurant pas sous les postes 1 à 16', sign: -1 },
  ],
};
