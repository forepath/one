import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const DATEV_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  BILLING_DATEV_EXPORT_ENABLED: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPORT_ENABLED:DATEV export`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPORT_ENABLED:Enables monthly DATEV exports.`,
  },
  BILLING_DATEV_EXPORT_CRON: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPORT_CRON:Export schedule`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPORT_CRON:Cron expression of the monthly export.`,
  },
  BILLING_DATEV_EXPORT_TIMEZONE: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPORT_TIMEZONE:Export time zone`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPORT_TIMEZONE:Time zone for the schedule and the export period.`,
  },
  BILLING_DATEV_UNIFIED_EXPORT_ENABLED: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_UNIFIED_EXPORT_ENABLED:Consolidated export`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_UNIFIED_EXPORT_ENABLED:Monthly export across all tenants.`,
  },
  BILLING_DATEV_TENANT_CONFIG: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_TENANT_CONFIG:Per-tenant JSON configuration`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_TENANT_CONFIG:Legacy JSON map of per-tenant DATEV values; tenant settings here take precedence.`,
  },
  BILLING_SHIPPING_REVENUE_ACCOUNT: {
    title: $localize`:@@featureBillingSettings-title-BILLING_SHIPPING_REVENUE_ACCOUNT:Shipping revenue account`,
    description: $localize`:@@featureBillingSettings-description-BILLING_SHIPPING_REVENUE_ACCOUNT:Revenue account for shipping charges with domestic VAT (bookkeeping and DATEV export). Empty books them like the goods.`,
  },
  BILLING_DATEV_CONSULTANT_NUMBER: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_CONSULTANT_NUMBER:Consultant number`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_CONSULTANT_NUMBER:DATEV Beraternummer (required for exports).`,
  },
  BILLING_DATEV_CLIENT_NUMBER: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_CLIENT_NUMBER:Client number`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_CLIENT_NUMBER:DATEV Mandantennummer (required for exports).`,
  },
  BILLING_DATEV_CHART_OF_ACCOUNTS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_CHART_OF_ACCOUNTS:Chart of accounts`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_CHART_OF_ACCOUNTS:SKR03 or SKR04.`,
  },
  BILLING_DATEV_ACCOUNT_LENGTH: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_ACCOUNT_LENGTH:Account length`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_ACCOUNT_LENGTH:Sachkontenlänge in the export header.`,
  },
  BILLING_DATEV_FISCAL_YEAR_START_MONTH: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_FISCAL_YEAR_START_MONTH:Fiscal year start month`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_FISCAL_YEAR_START_MONTH:First month of the fiscal year (1 to 12).`,
  },
  BILLING_DATEV_EXPORT_DICTATION_ABBR: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPORT_DICTATION_ABBR:Dictation abbreviation`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPORT_DICTATION_ABBR:Diktatkürzel in the export header.`,
  },
  BILLING_DATEV_EXPORT_INCLUDE_DOCUMENTS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPORT_INCLUDE_DOCUMENTS:Include documents`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPORT_INCLUDE_DOCUMENTS:Adds the PDF bundle and document links.`,
  },
  BILLING_DATEV_EXPORT_INCLUDE_BANK_POSTINGS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPORT_INCLUDE_BANK_POSTINGS:Include bank postings`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPORT_INCLUDE_BANK_POSTINGS:Adds bookings from bank statement lines.`,
  },
  BILLING_DATEV_REVENUE_ACCOUNT_STANDARD: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_REVENUE_ACCOUNT_STANDARD:Revenue account (standard rate)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_REVENUE_ACCOUNT_STANDARD:Empty uses the chart default.`,
  },
  BILLING_DATEV_REVENUE_ACCOUNT_REDUCED: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_REVENUE_ACCOUNT_REDUCED:Revenue account (reduced rate)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_REVENUE_ACCOUNT_REDUCED:Empty uses the chart default.`,
  },
  BILLING_DATEV_REVENUE_ACCOUNT_REVERSE_CHARGE: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_REVENUE_ACCOUNT_REVERSE_CHARGE:Revenue account (reverse charge)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_REVENUE_ACCOUNT_REVERSE_CHARGE:Empty uses the chart default.`,
  },
  BILLING_DATEV_REVENUE_ACCOUNT_OSS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_REVENUE_ACCOUNT_OSS:Revenue account (OSS)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_REVENUE_ACCOUNT_OSS:Empty uses the chart default.`,
  },
  BILLING_DATEV_REVENUE_ACCOUNT_THIRD_COUNTRY: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_REVENUE_ACCOUNT_THIRD_COUNTRY:Revenue account (third country)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_REVENUE_ACCOUNT_THIRD_COUNTRY:Empty uses the chart default.`,
  },
  BILLING_DATEV_DEBTOR_ACCOUNT_START: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_DEBTOR_ACCOUNT_START:First debtor account`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_DEBTOR_ACCOUNT_START:Start of the debtor number range.`,
  },
  BILLING_DATEV_DEBTOR_ACCOUNT_END: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_DEBTOR_ACCOUNT_END:Last debtor account`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_DEBTOR_ACCOUNT_END:End of the debtor number range.`,
  },
  BILLING_DATEV_CREDITOR_ACCOUNT_START: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_CREDITOR_ACCOUNT_START:First creditor account`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_CREDITOR_ACCOUNT_START:Start of the creditor number range.`,
  },
  BILLING_DATEV_CREDITOR_ACCOUNT_END: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_CREDITOR_ACCOUNT_END:Last creditor account`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_CREDITOR_ACCOUNT_END:End of the creditor number range.`,
  },
  BILLING_DATEV_EXPENSE_ACCOUNT_STANDARD: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPENSE_ACCOUNT_STANDARD:Expense account (standard rate)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPENSE_ACCOUNT_STANDARD:Empty uses the chart default.`,
  },
  BILLING_DATEV_EXPENSE_ACCOUNT_REDUCED: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPENSE_ACCOUNT_REDUCED:Expense account (reduced rate)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPENSE_ACCOUNT_REDUCED:Empty uses the chart default.`,
  },
  BILLING_DATEV_EXPENSE_ACCOUNT_REVERSE_CHARGE: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPENSE_ACCOUNT_REVERSE_CHARGE:Expense account (reverse charge)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPENSE_ACCOUNT_REVERSE_CHARGE:Empty uses the chart default.`,
  },
  BILLING_DATEV_EXPENSE_ACCOUNT_OSS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPENSE_ACCOUNT_OSS:Expense account (OSS)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPENSE_ACCOUNT_OSS:Empty uses the chart default.`,
  },
  BILLING_DATEV_EXPENSE_ACCOUNT_THIRD_COUNTRY: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPENSE_ACCOUNT_THIRD_COUNTRY:Expense account (third country)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPENSE_ACCOUNT_THIRD_COUNTRY:Empty uses the chart default.`,
  },
  BILLING_DATEV_BU_KEY_STANDARD: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_BU_KEY_STANDARD:Tax key (standard rate)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_BU_KEY_STANDARD:BU-Schlüssel; empty for automatic accounts.`,
  },
  BILLING_DATEV_BU_KEY_REDUCED: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_BU_KEY_REDUCED:Tax key (reduced rate)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_BU_KEY_REDUCED:BU-Schlüssel; empty for automatic accounts.`,
  },
  BILLING_DATEV_BU_KEY_REVERSE_CHARGE: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_BU_KEY_REVERSE_CHARGE:Tax key (reverse charge)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_BU_KEY_REVERSE_CHARGE:BU-Schlüssel for reverse charge revenue.`,
  },
  BILLING_DATEV_BU_KEY_OSS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_BU_KEY_OSS:Tax key (OSS)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_BU_KEY_OSS:BU-Schlüssel for OSS revenue.`,
  },
  BILLING_DATEV_BU_KEY_THIRD_COUNTRY: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_BU_KEY_THIRD_COUNTRY:Tax key (third country)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_BU_KEY_THIRD_COUNTRY:BU-Schlüssel for third-country revenue.`,
  },
  BILLING_DATEV_EXPENSE_BU_KEY_STANDARD: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPENSE_BU_KEY_STANDARD:Expense tax key (standard rate)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPENSE_BU_KEY_STANDARD:BU-Schlüssel for expenses.`,
  },
  BILLING_DATEV_EXPENSE_BU_KEY_REDUCED: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPENSE_BU_KEY_REDUCED:Expense tax key (reduced rate)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPENSE_BU_KEY_REDUCED:BU-Schlüssel for expenses.`,
  },
};
