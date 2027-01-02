import {
  AccountingAccountRole,
  AccountingAccountType,
  accountingCountry,
  type AccountingCountryProfile,
  type ChartTemplate,
  defineDecabillContributor,
  TaxCodeKind,
  type VatReturnDefinition,
} from '@forepath/decabill/backend/util-contributor-host';
import { RegistrationSet } from '@forepath/shared/backend/util-contributors';

const USTVA: VatReturnDefinition = {
  key: 'DE-USTVA',
  name: 'Umsatzsteuer-Voranmeldung',
  kind: 'periodic',
  periods: ['month', 'quarter'],
  boxes: [
    { box: '81', label: 'Umsätze 19 %', kind: 'base', roundDown: true },
    { box: '81T', label: 'Steuer auf Kz 81', kind: 'tax' },
    { box: '21', label: 'Nicht steuerbare sonstige Leistungen EU', kind: 'base', roundDown: true },
    { box: '46', label: 'Leistungen nach § 13b', kind: 'base', roundDown: true },
    { box: '47', label: 'Steuer auf Kz 46', kind: 'tax' },
    { box: '66', label: 'Vorsteuer aus Rechnungen', kind: 'tax' },
    { box: '67', label: 'Vorsteuer nach § 13b', kind: 'tax' },
    { box: '39', label: 'Sondervorauszahlung', kind: 'manual' },
    { box: '83', label: 'Vorauszahlung', kind: 'computed', formula: '81T + 47 - 66 - 67 - 39' },
  ],
  resultBox: '83',
  filingChannel: 'ELSTER',
  dueRule: '10th day after the period',
};
const listReturn = (key: string, kind: 'ec_sales_list' | 'oss'): VatReturnDefinition => ({
  key,
  name: key,
  kind,
  periods: ['quarter'],
  boxes: [],
  filingChannel: 'BZSt',
  dueRule: 'After the period',
});

/** As much of Germany as the tests of the host need. The real one is a contributor. */
export const GERMAN_PROFILE: AccountingCountryProfile = {
  country: 'DE',
  name: 'Deutschland',
  defaultTemplate: 'DE-SKR03',
  templates: ['DE-SKR03'],
  vatReturns: [USTVA, listReturn('DE-ZM', 'ec_sales_list'), listReturn('EU-OSS', 'oss')],
  balanceSheet: { key: 'DE-BALANCE', name: 'Bilanz', kind: 'balance_sheet' },
  profitAndLoss: { key: 'DE-GUV', name: 'GuV', kind: 'profit_and_loss' },
  exports: ['datev'],
  prerequisites: [{ env: 'BILLING_ISSUER_TAX_NUMBER', label: 'Steuernummer', requiredFor: ['DE-USTVA'] }],
  retention: { booksYears: 10, vouchersYears: 8 },
  defaultEinvoiceFormat: 'factur-x-en16931',
  mandatoryChart: false,
};

export const GERMAN_TEMPLATE: ChartTemplate = {
  key: 'DE-SKR03',
  country: 'DE',
  name: 'SKR 03',
  description: 'Part of the chart for tests',
  accountLength: 4,
  source: 'Test',
  accounts: [
    { number: '1200', name: 'Bank', type: AccountingAccountType.ASSET, role: AccountingAccountRole.BANK },
    {
      number: '1776',
      name: 'Umsatzsteuer 19 %',
      type: AccountingAccountType.LIABILITY,
      role: AccountingAccountRole.VAT_OUTPUT_STANDARD,
    },
    { number: '8400', name: 'Erlöse 19 %', type: AccountingAccountType.REVENUE, automaticTaxCode: 'OUT_STD' },
  ],
  taxCodes: [
    {
      code: 'OUT_STD',
      name: 'Umsatzsteuer 19 %',
      kind: TaxCodeKind.OUTPUT,
      rate: 19,
      accountRole: AccountingAccountRole.VAT_OUTPUT_STANDARD,
      baseBox: '81',
      taxBox: '81T',
    },
    { code: 'OUT_EXEMPT', name: 'Steuerfrei', kind: TaxCodeKind.EXEMPT, rate: 0 },
  ],
};

export const GERMAN_REGISTRATIONS = new RegistrationSet(
  [
    defineDecabillContributor({
      key: 'accounting-de',
      family: 'provider',
      displayName: 'Accounting for Germany',
      apiVersion: 1,
      contributes: [accountingCountry({ profile: GERMAN_PROFILE, templates: [GERMAN_TEMPLATE] })],
    }),
  ],
  { accepts: [] },
);
