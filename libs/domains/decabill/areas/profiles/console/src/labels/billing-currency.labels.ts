import type { CustomerCurrencyBlockerReason } from '@decabill/profiles-api';

/** Warning shown on the billing currency card while the currency cannot be changed (something is still open). */
export function billingCurrencyLockedLabel(): string {
  return $localize`:@@featureBillingCurrency-lockedWarning:The billing currency cannot be changed while something is still open`;
}

/** Label of an open item kind that keeps the billing currency fixed. */
export function customerCurrencyBlockerLabel(reason: CustomerCurrencyBlockerReason): string {
  switch (reason) {
    case 'subscriptions':
      return $localize`:@@featureBillingCurrency-blocker-subscriptions:Subscriptions that have not ended`;
    case 'open_positions':
      return $localize`:@@featureBillingCurrency-blocker-openPositions:Charges not billed yet`;
    case 'invoices':
      return $localize`:@@featureBillingCurrency-blocker-invoices:Invoices with an open balance or credit`;
    case 'offers':
      return $localize`:@@featureBillingCurrency-blocker-offers:Offers awaiting an answer or not fulfilled yet`;
    case 'promotions':
      return $localize`:@@featureBillingCurrency-blocker-promotions:Promotion credit left`;
    default:
      return reason;
  }
}
