import type { CustomerProfileEntity } from '../entities/customer-profile.entity';

/** A reusable payment method is on file, so invoices can be collected automatically. */
export function hasUsablePaymentMethod(
  profile: Pick<CustomerProfileEntity, 'defaultPaymentMethodExternalId' | 'stripeCustomerId'>,
): boolean {
  return Boolean(profile.defaultPaymentMethodExternalId && profile.stripeCustomerId);
}
