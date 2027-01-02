import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const INVOICES_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  BILLING_DEFAULT_PAYMENT_DUE_DAYS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_PAYMENT_DUE_DAYS:Payment terms (days)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_PAYMENT_DUE_DAYS:Invoices are payable within this many days unless plans or documents set terms.`,
  },
  BILLING_DEFAULT_DELIVERY_TERMS_CODE: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_DELIVERY_TERMS_CODE:Delivery terms`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_DELIVERY_TERMS_CODE:Default Incoterms rule or CUSTOM.`,
  },
  BILLING_DEFAULT_DELIVERY_TERMS_PLACE: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_DELIVERY_TERMS_PLACE:Delivery place`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_DELIVERY_TERMS_PLACE:Named place of the Incoterms rule.`,
  },
  BILLING_DEFAULT_DELIVERY_TERMS_TEXT: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_DELIVERY_TERMS_TEXT:Delivery terms text`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_DELIVERY_TERMS_TEXT:Free text; required for CUSTOM.`,
  },
  BILLING_DEFAULT_DELIVERY_TERMS_TEXT_EN: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_DELIVERY_TERMS_TEXT_EN:Delivery terms text (English)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_DELIVERY_TERMS_TEXT_EN:Used on English documents instead of the delivery terms text; empty uses the delivery terms text.`,
  },
  BILLING_DEFAULT_DELIVERY_TERMS_TEXT_DE: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_DELIVERY_TERMS_TEXT_DE:Delivery terms text (German)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_DELIVERY_TERMS_TEXT_DE:Used on German documents instead of the delivery terms text; empty uses the delivery terms text.`,
  },
  BILLING_EINVOICE_FORMAT: {
    title: $localize`:@@featureBillingSettings-title-BILLING_EINVOICE_FORMAT:E-invoice format`,
    description: $localize`:@@featureBillingSettings-description-BILLING_EINVOICE_FORMAT:Default format; empty derives it from the issuer country.`,
  },
  INVOICE_OVERDUE_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-INVOICE_OVERDUE_SCHEDULER_INTERVAL:Overdue invoices: interval`,
    description: $localize`:@@featureBillingSettings-description-INVOICE_OVERDUE_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
  INVOICE_OVERDUE_SCHEDULER_BATCH_SIZE: {
    title: $localize`:@@featureBillingSettings-title-INVOICE_OVERDUE_SCHEDULER_BATCH_SIZE:Overdue invoices: batch size`,
    description: $localize`:@@featureBillingSettings-description-INVOICE_OVERDUE_SCHEDULER_BATCH_SIZE:Items processed per run.`,
  },
  OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL:Open position invoicing: interval`,
    description: $localize`:@@featureBillingSettings-description-OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
};
