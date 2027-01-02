import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const OFFERS_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  BILLING_OFFER_INVOICING_MODE: {
    title: $localize`:@@featureBillingSettings-title-BILLING_OFFER_INVOICING_MODE:Offer invoicing`,
    description: $localize`:@@featureBillingSettings-description-BILLING_OFFER_INVOICING_MODE:When one-off positions of accepted offers are invoiced: immediate, delayed or manual. Offers can override it.`,
  },
  BILLING_OFFER_INVOICE_DELAY_DAYS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_OFFER_INVOICE_DELAY_DAYS:Offer invoice delay (days)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_OFFER_INVOICE_DELAY_DAYS:Days between fulfillment and the invoice for delayed offer invoicing.`,
  },
  OFFER_EXPIRATION_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-OFFER_EXPIRATION_SCHEDULER_INTERVAL:Offer expiration: interval`,
    description: $localize`:@@featureBillingSettings-description-OFFER_EXPIRATION_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
  OFFER_FULFILLMENT_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-OFFER_FULFILLMENT_SCHEDULER_INTERVAL:Offer fulfillment: interval`,
    description: $localize`:@@featureBillingSettings-description-OFFER_FULFILLMENT_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
  OFFER_INVOICE_RELEASE_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-OFFER_INVOICE_RELEASE_SCHEDULER_INTERVAL:Held offer invoices: interval`,
    description: $localize`:@@featureBillingSettings-description-OFFER_INVOICE_RELEASE_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 300000 or 5m).`,
  },
};
