import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const DUNNING_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  DUNNING_MODE: {
    title: $localize`:@@featureBillingSettings-title-DUNNING_MODE:Dunning mode`,
    description: $localize`:@@featureBillingSettings-description-DUNNING_MODE:off only flags overdue invoices; proposal lists due notices for admins to release (Administration, Dunning); automatic issues and sends them by email. Levels are set on the Dunning page.`,
  },
  DUNNING_MIN_AMOUNT: {
    title: $localize`:@@featureBillingSettings-title-DUNNING_MIN_AMOUNT:Minimum open amount`,
    description: $localize`:@@featureBillingSettings-description-DUNNING_MIN_AMOUNT:Invoices with a lower open amount are not dunned (0 = all).`,
  },
  DUNNING_INTEREST_RULE: {
    title: $localize`:@@featureBillingSettings-title-DUNNING_INTEREST_RULE:Default interest`,
    description: $localize`:@@featureBillingSettings-description-DUNNING_INTEREST_RULE:de_bgb_288: statutory default interest in Germany (base rate plus 5 points for consumers, plus 9 points for businesses, § 288 BGB); eu_late_payment: EU Late Payment Directive (reference rate plus 8 points, businesses only); fixed: a rate agreed in your terms; off: no interest. Interest is charged from default and booked when it is paid.`,
  },
  DUNNING_INTEREST_FIXED_RATE_PERCENT: {
    title: $localize`:@@featureBillingSettings-title-DUNNING_INTEREST_FIXED_RATE_PERCENT:Agreed interest rate (%)`,
    description: $localize`:@@featureBillingSettings-description-DUNNING_INTEREST_FIXED_RATE_PERCENT:Annual rate for the rule fixed. Only valid if it is agreed in your contract or terms.`,
  },
  DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT: {
    title: $localize`:@@featureBillingSettings-title-DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT:Reference rate override (%)`,
    description: $localize`:@@featureBillingSettings-description-DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT:Base or reference rate to use instead of the built-in table (for a new half-year before an update). May be negative.`,
  },
  DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM: {
    title: $localize`:@@featureBillingSettings-title-DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM:Reference rate override valid from`,
    description: $localize`:@@featureBillingSettings-description-DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM:Start of the half-year the override applies to: a 1 January or 1 July date (YYYY-01-01 or YYYY-07-01).`,
  },
  DUNNING_FLAT_FEE_BUSINESS: {
    title: $localize`:@@featureBillingSettings-title-DUNNING_FLAT_FEE_BUSINESS:Flat fee for businesses`,
    description: $localize`:@@featureBillingSettings-description-DUNNING_FLAT_FEE_BUSINESS:Charges business customers the statutory flat fee of 40 EUR once per overdue invoice (§ 288 (5) BGB, EU Late Payment Directive). Never charged to consumers.`,
  },
  DUNNING_ORDER_BLOCK_THRESHOLD: {
    title: $localize`:@@featureBillingSettings-title-DUNNING_ORDER_BLOCK_THRESHOLD:Block new orders from`,
    description: $localize`:@@featureBillingSettings-description-DUNNING_ORDER_BLOCK_THRESHOLD:Customers cannot order while an invoice of theirs has reached this level: off, a dunning level from 1 to 9, or collection (an invoice was handed over).`,
  },
  DUNNING_SUSPENSION_THRESHOLD: {
    title: $localize`:@@featureBillingSettings-title-DUNNING_SUSPENSION_THRESHOLD:Suspend services from`,
    description: $localize`:@@featureBillingSettings-description-DUNNING_SUSPENSION_THRESHOLD:Services of the customer are suspended (powered off, all customer actions blocked) once an invoice reaches this level: off, a dunning level from 1 to 9, or collection. They are restored automatically after payment.`,
  },
  COLLECTION_MODE: {
    title: $localize`:@@featureBillingSettings-title-COLLECTION_MODE:Collection handover`,
    description: $localize`:@@featureBillingSettings-description-COLLECTION_MODE:manual lists invoices whose last notice deadline has passed for admins to hand over; automatic hands them over to the collection provider by itself.`,
  },
  COLLECTION_HANDOVER_GRACE_DAYS: {
    title: $localize`:@@featureBillingSettings-title-COLLECTION_HANDOVER_GRACE_DAYS:Handover grace period (days)`,
    description: $localize`:@@featureBillingSettings-description-COLLECTION_HANDOVER_GRACE_DAYS:Days after the deadline of the last notice before an invoice is ready for collection.`,
  },
  BILLING_DEFAULT_COLLECTION_PROVIDER: {
    title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_COLLECTION_PROVIDER:Collection provider`,
    description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_COLLECTION_PROVIDER:manual: a case file (PDF and JSON) for any collection agency; payouts and outcomes are recorded by admins. Other values select an integrated provider.`,
  },
  COLLECTION_AGENCY_NAME: {
    title: $localize`:@@featureBillingSettings-title-COLLECTION_AGENCY_NAME:Collection agency`,
    description: $localize`:@@featureBillingSettings-description-COLLECTION_AGENCY_NAME:Name of the agency you work with (manual provider); shown to customers once an invoice was handed over.`,
  },
  COLLECTION_AGENCY_EMAIL: {
    title: $localize`:@@featureBillingSettings-title-COLLECTION_AGENCY_EMAIL:Collection agency email`,
    description: $localize`:@@featureBillingSettings-description-COLLECTION_AGENCY_EMAIL:Case files of new handovers are emailed to this address (manual provider). Leave empty to download them yourself.`,
  },
  DUNNING_SCHEDULER_INTERVAL: {
    title: $localize`:@@featureBillingSettings-title-DUNNING_SCHEDULER_INTERVAL:Dunning: interval`,
    description: $localize`:@@featureBillingSettings-description-DUNNING_SCHEDULER_INTERVAL:How often the dunning run checks for due notices and handovers (e.g. 3600000 or 1h).`,
  },
  DUNNING_SCHEDULER_BATCH_SIZE: {
    title: $localize`:@@featureBillingSettings-title-DUNNING_SCHEDULER_BATCH_SIZE:Dunning: batch size`,
    description: $localize`:@@featureBillingSettings-description-DUNNING_SCHEDULER_BATCH_SIZE:Items processed per run.`,
  },
};
