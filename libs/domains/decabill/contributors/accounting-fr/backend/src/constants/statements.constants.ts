import { type StatementLayout } from '@forepath/decabill/backend/util-contributor-host';

export const BALANCE_SHEET: StatementLayout = {
  key: 'FR-PCG-BILAN',
  name: 'Bilan (modèle PCG, système de base)',
  kind: 'balance_sheet',
  assets: [
    {
      code: 'BS.AI',
      label: 'Actif immobilisé',
      children: [
        { code: 'BS.AI.inc', label: 'Immobilisations incorporelles' },
        { code: 'BS.AI.corp', label: 'Immobilisations corporelles' },
        { code: 'BS.AI.fin', label: 'Immobilisations financières' },
      ],
    },
    {
      code: 'BS.AC',
      label: 'Actif circulant',
      children: [
        { code: 'BS.AC.stocks', label: 'Stocks et en-cours' },
        { code: 'BS.AC.clients', label: 'Créances clients et comptes rattachés' },
        { code: 'BS.AC.autres', label: 'Autres créances' },
        { code: 'BS.AC.vmp', label: 'Valeurs mobilières de placement' },
        { code: 'BS.AC.dispo', label: 'Disponibilités' },
      ],
    },
    { code: 'BS.CCA', label: "Charges constatées d'avance" },
  ],
  equityAndLiabilities: [
    {
      code: 'BS.CP',
      label: 'Capitaux propres',
      children: [
        { code: 'BS.CP.capital', label: "Capital (dont compte de l'exploitant)" },
        { code: 'BS.CP.reserves', label: 'Réserves' },
        { code: 'BS.CP.ran', label: 'Report à nouveau' },
        { code: 'BS.CP.res', label: "Résultat de l'exercice" },
      ],
    },
    { code: 'BS.PR', label: 'Provisions' },
    {
      code: 'BS.D',
      label: 'Dettes',
      children: [
        { code: 'BS.D.emprunts', label: 'Emprunts et dettes financières' },
        { code: 'BS.D.avances', label: 'Avances et acomptes reçus sur commandes en cours' },
        { code: 'BS.D.fourn', label: 'Dettes fournisseurs et comptes rattachés' },
        { code: 'BS.D.fisc', label: 'Dettes fiscales et sociales' },
        { code: 'BS.D.autres', label: 'Autres dettes' },
      ],
    },
    { code: 'BS.PCA', label: "Produits constatés d'avance" },
  ],
  resultPosition: 'BS.CP.res',
};

export const PROFIT_AND_LOSS: StatementLayout = {
  key: 'FR-PCG-CR',
  name: 'Compte de résultat (modèle PCG, en liste)',
  kind: 'profit_and_loss',
  lines: [
    {
      code: 'PL.PE',
      label: "Produits d'exploitation",
      sign: 1,
      children: [
        { code: 'PL.PE.march', label: 'Ventes de marchandises', sign: 1 },
        { code: 'PL.PE.serv', label: 'Production vendue (biens et services)', sign: 1 },
        { code: 'PL.PE.autres', label: 'Autres produits', sign: 1 },
      ],
    },
    {
      code: 'PL.CE',
      label: "Charges d'exploitation",
      sign: -1,
      children: [
        { code: 'PL.CE.achats', label: 'Achats de marchandises', sign: -1 },
        { code: 'PL.CE.var', label: 'Variation de stock (marchandises)', sign: -1 },
        { code: 'PL.CE.ext', label: 'Autres achats et charges externes', sign: -1 },
        { code: 'PL.CE.impots', label: 'Impôts, taxes et versements assimilés', sign: -1 },
        { code: 'PL.CE.pers', label: 'Salaires, traitements et charges sociales', sign: -1 },
        { code: 'PL.CE.dot', label: 'Dotations aux amortissements et aux provisions', sign: -1 },
        { code: 'PL.CE.autres', label: 'Autres charges', sign: -1 },
      ],
    },
    { code: 'PL.PF', label: 'Produits financiers', sign: 1 },
    { code: 'PL.CF', label: 'Charges financières', sign: -1 },
    { code: 'PL.PX', label: 'Produits exceptionnels', sign: 1 },
    { code: 'PL.CX', label: 'Charges exceptionnelles', sign: -1 },
    { code: 'PL.IS', label: 'Impôts sur les bénéfices', sign: -1 },
  ],
};

export const CASH_BASIS: StatementLayout = {
  key: 'FR-BNC-2035',
  name: 'Recettes / dépenses (BNC – déclaration contrôlée 2035, micro-BNC)',
  kind: 'cash_basis',
  lines: [
    {
      code: 'REC',
      label: 'Recettes',
      sign: 1,
      children: [
        { code: 'REC.hon', label: 'Recettes encaissées (honoraires, prestations, ventes)', sign: 1 },
        { code: 'REC.div', label: 'Produits divers', sign: 1 },
        { code: 'REC.tva', label: 'TVA collectée encaissée (comptabilité TTC)', sign: 1 },
      ],
    },
    {
      code: 'DEP',
      label: 'Dépenses',
      sign: -1,
      children: [
        { code: 'DEP.achats', label: 'Achats', sign: -1 },
        { code: 'DEP.ext', label: 'Travaux, fournitures et services extérieurs', sign: -1 },
        { code: 'DEP.fin', label: 'Frais financiers', sign: -1 },
        { code: 'DEP.div', label: 'Autres frais divers de gestion', sign: -1 },
        { code: 'DEP.amort', label: 'Dotations aux amortissements', sign: -1 },
        { code: 'DEP.tva', label: 'TVA déductible et TVA reversée au Trésor (comptabilité TTC)', sign: -1 },
      ],
    },
  ],
};
