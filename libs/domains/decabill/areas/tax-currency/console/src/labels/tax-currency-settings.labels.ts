import { currencyOptionLabel } from '@forepath/decabill/frontend/ui-currency';
import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const TAX_CURRENCY_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  BILLING_DEFAULT_CURRENCY: {
    title: $localize`:@@tax-currency-setting-title-BILLING_DEFAULT_CURRENCY:Default customer currency`,
    description: $localize`:@@tax-currency-setting-description-BILLING_DEFAULT_CURRENCY:Default currency for new billing profiles and landing page prices (ISO code).`,
    optionLabel: currencyOptionLabel,
  },
  BILLING_TAX_RATE_STANDARD: {
    title: $localize`:@@tax-currency-setting-title-BILLING_TAX_RATE_STANDARD:Standard VAT rate (%)`,
    description: $localize`:@@tax-currency-setting-description-BILLING_TAX_RATE_STANDARD:Used when the EU tax table has no entry for the issuer country.`,
  },
  BILLING_TAX_RATE_REDUCED: {
    title: $localize`:@@tax-currency-setting-title-BILLING_TAX_RATE_REDUCED:Reduced VAT rate (%)`,
    description: $localize`:@@tax-currency-setting-description-BILLING_TAX_RATE_REDUCED:Used when the EU tax table has no entry for the issuer country.`,
  },
  BILLING_OSS_REGISTERED: {
    title: $localize`:@@tax-currency-setting-title-BILLING_OSS_REGISTERED:OSS registered`,
    description: $localize`:@@tax-currency-setting-description-BILLING_OSS_REGISTERED:Always charges destination-country VAT for EU consumers.`,
  },
  BILLING_OSS_THRESHOLD_EUR: {
    title: $localize`:@@tax-currency-setting-title-BILLING_OSS_THRESHOLD_EUR:OSS threshold (EUR)`,
    description: $localize`:@@tax-currency-setting-description-BILLING_OSS_THRESHOLD_EUR:Cross-border EU B2C net threshold.`,
  },
  BILLING_NON_EU_ISSUER_EU_B2B_CHARGE_VAT: {
    title: $localize`:@@tax-currency-setting-title-BILLING_NON_EU_ISSUER_EU_B2B_CHARGE_VAT:Charge VAT to EU businesses`,
    description: $localize`:@@tax-currency-setting-description-BILLING_NON_EU_ISSUER_EU_B2B_CHARGE_VAT:Non-EU issuers charge customer-country VAT to EU businesses.`,
  },
  BILLING_ACCOUNTING_FX_SOURCE: {
    title: $localize`:@@tax-currency-setting-title-BILLING_ACCOUNTING_FX_SOURCE:Exchange rate source`,
    description: $localize`:@@tax-currency-setting-description-BILLING_ACCOUNTING_FX_SOURCE:ECB reference rates or manual rates.`,
  },
  BILLING_ACCOUNTING_ECB_RATES_URL: {
    title: $localize`:@@tax-currency-setting-title-BILLING_ACCOUNTING_ECB_RATES_URL:ECB rates URL`,
    description: $localize`:@@tax-currency-setting-description-BILLING_ACCOUNTING_ECB_RATES_URL:HTTPS URL of the ECB daily feed.`,
  },
  BILLING_ACCOUNTING_FX_CRON: {
    title: $localize`:@@tax-currency-setting-title-BILLING_ACCOUNTING_FX_CRON:Rate fetch schedule`,
    description: $localize`:@@tax-currency-setting-description-BILLING_ACCOUNTING_FX_CRON:Cron expression of the rate fetch.`,
  },
};
