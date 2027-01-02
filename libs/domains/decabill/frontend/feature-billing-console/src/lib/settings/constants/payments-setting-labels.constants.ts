import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const PAYMENTS_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  BILLING_DEFAULT_PAYMENT_PROCESSOR: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_PAYMENT_PROCESSOR:Default payment processor`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_PAYMENT_PROCESSOR:Processor used when an invoice names none.`,
  },
  BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT: {
    title: $localize`:@@featureBillingSettings-title-BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT:Minimum payable amount`,
    description: $localize`:@@featureBillingSettings-description-BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT:Smaller balances are held until the next billing day.`,
  },
  STRIPE_SECRET_KEY: {
    title: $localize`:@@featureBillingSettings-title-STRIPE_SECRET_KEY:Stripe secret key`,
    description: $localize`:@@featureBillingSettings-description-STRIPE_SECRET_KEY:Secret API key of the Stripe account.`,
  },
  STRIPE_WEBHOOK_SECRET: {
    title: $localize`:@@featureBillingSettings-title-STRIPE_WEBHOOK_SECRET:Stripe webhook secret`,
    description: $localize`:@@featureBillingSettings-description-STRIPE_WEBHOOK_SECRET:Signing secret of the Stripe webhook endpoint.`,
  },
  STRIPE_CHECKOUT_SUCCESS_URL: {
    title: $localize`:@@featureBillingSettings-title-STRIPE_CHECKOUT_SUCCESS_URL:Checkout success URL`,
    description: $localize`:@@featureBillingSettings-description-STRIPE_CHECKOUT_SUCCESS_URL:Redirect after a successful checkout.`,
  },
  STRIPE_CHECKOUT_CANCEL_URL: {
    title: $localize`:@@featureBillingSettings-title-STRIPE_CHECKOUT_CANCEL_URL:Checkout cancel URL`,
    description: $localize`:@@featureBillingSettings-description-STRIPE_CHECKOUT_CANCEL_URL:Redirect after a cancelled checkout.`,
  },
  STRIPE_CHECKOUT_FRAUD_PROTECTION_ENABLED: {
    title: $localize`:@@featureBillingSettings-title-STRIPE_CHECKOUT_FRAUD_PROTECTION_ENABLED:Checkout fraud protection`,
    description: $localize`:@@featureBillingSettings-description-STRIPE_CHECKOUT_FRAUD_PROTECTION_ENABLED:Asks Stripe for fraud checks in checkout.`,
  },
  BILLING_AUTO_PAYMENT_RETRY_DELAY_1_MS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_AUTO_PAYMENT_RETRY_DELAY_1_MS:First retry delay (ms)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_AUTO_PAYMENT_RETRY_DELAY_1_MS:Delay after the first failed automatic payment.`,
  },
  BILLING_AUTO_PAYMENT_RETRY_DELAY_2_MS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_AUTO_PAYMENT_RETRY_DELAY_2_MS:Second retry delay (ms)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_AUTO_PAYMENT_RETRY_DELAY_2_MS:Delay after the second failed automatic payment.`,
  },
  BILLING_AUTO_PAYMENT_PENDING_SAFETY_DELAY_MS: {
    title: $localize`:@@featureBillingSettings-title-BILLING_AUTO_PAYMENT_PENDING_SAFETY_DELAY_MS:Pending payment delay (ms)`,
    description: $localize`:@@featureBillingSettings-description-BILLING_AUTO_PAYMENT_PENDING_SAFETY_DELAY_MS:Safety delay for pending or SCA payments.`,
  },
  INVOICE_AUTO_PAYMENT_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-INVOICE_AUTO_PAYMENT_SCHEDULER_INTERVAL:Automatic payments: interval`,
    description: $localize`:@@featureBillingSettings-description-INVOICE_AUTO_PAYMENT_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
  },
  INVOICE_AUTO_PAYMENT_SCHEDULER_BATCH_SIZE: {
    title: $localize`:@@featureBillingSettings-title-INVOICE_AUTO_PAYMENT_SCHEDULER_BATCH_SIZE:Automatic payments: batch size`,
    description: $localize`:@@featureBillingSettings-description-INVOICE_AUTO_PAYMENT_SCHEDULER_BATCH_SIZE:Items processed per run.`,
  },
};
