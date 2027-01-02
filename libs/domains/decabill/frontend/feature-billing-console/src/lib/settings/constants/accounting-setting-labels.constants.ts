import { currencyOptionLabel } from '@forepath/decabill/frontend/ui-currency';
import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const ACCOUNTING_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  BILLING_ACCOUNTING_ENABLED: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_ENABLED:Accounting`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_ENABLED:Enables double-entry bookkeeping (needs a complete issuer).`,
  },
  BILLING_ACCOUNTING_COUNTRY: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_COUNTRY:Accounting country`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_COUNTRY:Country profile; empty uses the issuer country.`,
  },
  BILLING_ACCOUNTING_CHART_TEMPLATE: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_CHART_TEMPLATE:Chart template`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_CHART_TEMPLATE:Template of the first chart (e.g. DE-SKR04).`,
  },
  BILLING_ACCOUNTING_METHOD: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_METHOD:Accounting method`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_METHOD:Accrual or cash basis.`,
  },
  BILLING_ACCOUNTING_VAT_BASIS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_VAT_BASIS:VAT basis`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_VAT_BASIS:Invoice (Soll) or payment (Ist).`,
  },
  BILLING_ACCOUNTING_FISCAL_YEAR_START_MONTH: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_FISCAL_YEAR_START_MONTH:Fiscal year start month`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_FISCAL_YEAR_START_MONTH:First month of the fiscal year (1 to 12).`,
  },
  BILLING_ACCOUNTING_START_DATE: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_START_DATE:Bookkeeping start`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_START_DATE:Date (YYYY-MM-DD); earlier open items become opening balances.`,
  },
  BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY:Ledger currency`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY:Currency of the ledger (ISO code). Tenants sharing the books must all use the same currency; VAT returns are converted into the VAT currency of the country when it differs.`,
    optionLabel: currencyOptionLabel,
  },
  BILLING_ACCOUNTING_TIMEZONE: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_TIMEZONE:Booking time zone`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_TIMEZONE:Turns timestamps into booking dates.`,
  },
  BILLING_ACCOUNTING_VAT_RETURN_PERIOD: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_VAT_RETURN_PERIOD:VAT return period`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_VAT_RETURN_PERIOD:Default period of VAT returns in the console.`,
  },
  BILLING_ACCOUNTING_AUTO_MATCH_THRESHOLD: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_AUTO_MATCH_THRESHOLD:Auto-match threshold`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_AUTO_MATCH_THRESHOLD:Minimum score (0 to 1) for automatic reconciliation.`,
  },
  BILLING_ACCOUNTING_ASSET_GWG_LIMIT: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_ASSET_GWG_LIMIT:Low-value asset limit`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_ASSET_GWG_LIMIT:Assets up to this value are written off immediately.`,
  },
  BILLING_ACCOUNTING_ASSET_POOL_ENABLED: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_ASSET_POOL_ENABLED:Asset pool`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_ASSET_POOL_ENABLED:German pool depreciation (Sammelposten).`,
  },
  BILLING_ACCOUNTING_ASSET_POOL_LOWER: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_ASSET_POOL_LOWER:Asset pool lower limit`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_ASSET_POOL_LOWER:Lower value limit of the pool.`,
  },
  BILLING_ACCOUNTING_ASSET_POOL_UPPER: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_ASSET_POOL_UPPER:Asset pool upper limit`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_ASSET_POOL_UPPER:Upper value limit of the pool.`,
  },
  BILLING_ACCOUNTING_BANK_IMPORT_MAX_BYTES: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_BANK_IMPORT_MAX_BYTES:Statement upload limit (bytes)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_BANK_IMPORT_MAX_BYTES:Largest bank statement file accepted.`,
  },
  BILLING_ACCOUNTING_PROCESSOR_SYNC_CRON: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_PROCESSOR_SYNC_CRON:Processor sync schedule`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_PROCESSOR_SYNC_CRON:Cron expression of the payment processor balance sync.`,
  },
  BILLING_ACCOUNTING_CATCH_UP_INTERVAL_MS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_CATCH_UP_INTERVAL_MS:Posting catch-up interval`,
    description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_CATCH_UP_INTERVAL_MS:Backfill and retry of failed postings.`,
  },
};
