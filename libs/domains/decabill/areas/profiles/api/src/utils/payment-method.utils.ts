import type { CustomerRecord } from '../types/profile-records.types';

/** Invoices can be charged without the customer. */
export const hasUsablePaymentMethod = (
  profile: Pick<CustomerRecord, 'defaultPaymentMethodExternalId' | 'stripeCustomerId'>,
): boolean => Boolean(profile.defaultPaymentMethodExternalId && profile.stripeCustomerId);
