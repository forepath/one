import { type VatReturnDefinition } from '@forepath/decabill/backend/util-contributor-host';

export const VAT100: VatReturnDefinition = {
  key: 'UK-VAT100',
  name: 'VAT return (VAT100, Making Tax Digital)',
  kind: 'periodic',
  periods: ['quarter', 'month'],
  boxes: [
    { box: '1', label: 'Box 1 – VAT due on sales and other outputs', kind: 'tax' },
    {
      box: '2',
      label: 'Box 2 – VAT due on acquisitions of goods from EU member states (Northern Ireland only)',
      kind: 'manual',
    },
    { box: '3', label: 'Box 3 – Total VAT due', kind: 'computed', formula: '1 + 2' },
    { box: '4', label: 'Box 4 – VAT reclaimed on purchases and other inputs', kind: 'tax' },
    { box: '5', label: 'Box 5 – Net VAT to pay to HMRC or reclaim', kind: 'computed', formula: '1 + 2 - 4' },
    {
      box: '6',
      label: 'Box 6 – Total value of sales and all other outputs excluding VAT',
      kind: 'base',
      roundDown: true,
    },
    {
      box: '7',
      label: 'Box 7 – Total value of purchases and all other inputs excluding VAT',
      kind: 'base',
      roundDown: true,
    },
    {
      box: '8',
      label: 'Box 8 – Total value of supplies of goods to EU member states (Northern Ireland only)',
      kind: 'manual',
    },
    {
      box: '9',
      label: 'Box 9 – Total value of acquisitions of goods from EU member states (Northern Ireland only)',
      kind: 'manual',
    },
  ],
  resultBox: '5',
  filingChannel: 'MTD-compatible software via the HMRC VAT API (Decabill does not submit)',
  filingUrl: 'https://www.gov.uk/submit-vat-return',
  // Boxes 6–9 are submitted in whole pounds through the MTD VAT API.
  dueRule: '1 calendar month and 7 days after the end of the period (return and cleared payment)',
};
