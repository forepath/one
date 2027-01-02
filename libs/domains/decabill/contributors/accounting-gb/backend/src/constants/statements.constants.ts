import { type StatementLayout } from '@forepath/decabill/backend/util-contributor-host';

export const BALANCE_SHEET: StatementLayout = {
  key: 'GB-FRS102-1A-BS',
  name: 'Balance sheet (Companies Act 2006, SI 2008/409 Sch. 1 format 1; FRS 102 Section 1A)',
  kind: 'balance_sheet',
  assets: [
    {
      code: 'BS.FA',
      label: 'Fixed assets',
      children: [
        { code: 'BS.FA.int', label: 'Intangible assets' },
        { code: 'BS.FA.tan', label: 'Tangible assets' },
        { code: 'BS.FA.inv', label: 'Investments' },
      ],
    },
    {
      code: 'BS.CA',
      label: 'Current assets',
      children: [
        { code: 'BS.CA.stock', label: 'Stocks' },
        { code: 'BS.CA.debtors', label: 'Debtors – trade debtors' },
        { code: 'BS.CA.other', label: 'Debtors – other debtors, prepayments and accrued income' },
        { code: 'BS.CA.cash', label: 'Cash at bank and in hand' },
      ],
    },
  ],
  equityAndLiabilities: [
    {
      code: 'BS.CL',
      label: 'Creditors: amounts falling due within one year',
      children: [
        { code: 'BS.CL.trade', label: 'Trade creditors' },
        { code: 'BS.CL.poa', label: 'Payments received on account' },
        { code: 'BS.CL.tax', label: 'Taxation and social security' },
        { code: 'BS.CL.other', label: 'Other creditors, accruals and deferred income' },
      ],
    },
    { code: 'BS.LT', label: 'Creditors: amounts falling due after more than one year' },
    { code: 'BS.PROV', label: 'Provisions for liabilities' },
    {
      code: 'BS.CR',
      label: 'Capital and reserves',
      children: [
        { code: 'BS.CR.share', label: 'Called up share capital / capital account' },
        { code: 'BS.CR.pl', label: 'Profit and loss account' },
        { code: 'BS.CR.owner', label: "Owner's current account (sole traders / partnerships)" },
      ],
    },
  ],
  resultPosition: 'BS.CR.pl',
};

export const PROFIT_AND_LOSS: StatementLayout = {
  key: 'GB-FRS102-1A-PL',
  name: 'Profit and loss account (Companies Act 2006, SI 2008/409 Sch. 1 format 1; FRS 102 Section 1A)',
  kind: 'profit_and_loss',
  lines: [
    { code: 'PL.turnover', label: 'Turnover', sign: 1 },
    { code: 'PL.cos', label: 'Cost of sales', sign: -1 },
    { code: 'PL.distribution', label: 'Distribution costs', sign: -1 },
    { code: 'PL.admin', label: 'Administrative expenses', sign: -1 },
    { code: 'PL.otherinc', label: 'Other operating income', sign: 1 },
    { code: 'PL.intrec', label: 'Interest receivable and similar income', sign: 1 },
    { code: 'PL.intpay', label: 'Interest payable and similar expenses', sign: -1 },
    { code: 'PL.tax', label: 'Tax on profit', sign: -1 },
  ],
};

export const CASH_BASIS: StatementLayout = {
  key: 'GB-CASH-BASIS',
  name: 'Cash basis (self-employment, SA103)',
  kind: 'cash_basis',
  lines: [
    {
      code: 'CB.I',
      label: 'Business income',
      sign: 1,
      children: [
        { code: 'CB.I.turnover', label: 'Turnover (takings, fees, sales)', sign: 1 },
        { code: 'CB.I.other', label: 'Other business income', sign: 1 },
        { code: 'CB.I.vat', label: 'VAT received (when VAT-inclusive figures are used)', sign: 1 },
      ],
    },
    {
      code: 'CB.E',
      label: 'Allowable expenses',
      sign: -1,
      children: [
        { code: 'CB.E.goods', label: 'Cost of goods bought for resale or goods used', sign: -1 },
        { code: 'CB.E.services', label: 'Payments to subcontractors and contracted services', sign: -1 },
        { code: 'CB.E.office', label: 'Phone, fax, stationery and other office costs', sign: -1 },
        { code: 'CB.E.finance', label: 'Bank, credit card and other financial charges', sign: -1 },
        { code: 'CB.E.capital', label: 'Equipment and capital expenditure (cash basis)', sign: -1 },
        { code: 'CB.E.other', label: 'Other allowable business expenses', sign: -1 },
        { code: 'CB.E.vat', label: 'VAT paid (when VAT-inclusive figures are used)', sign: -1 },
      ],
    },
  ],
};
