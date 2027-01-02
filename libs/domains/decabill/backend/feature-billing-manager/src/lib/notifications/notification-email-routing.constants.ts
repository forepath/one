import { CLOUD_ACCOUNTS_EMAIL_ROUTING } from './cloud-accounts/cloud-accounts-emails.constants';
import { DNS_EMAIL_ROUTING } from './dns/dns-emails.constants';
import { DOCUMENTS_EMAIL_ROUTING } from './documents/documents-emails.constants';
import { DUNNING_EMAIL_ROUTING } from './dunning/dunning-emails.constants';
import { INVOICES_EMAIL_ROUTING } from './invoices/invoices-emails.constants';
import { OFFERS_EMAIL_ROUTING } from './offers/offers-emails.constants';
import { PAYMENTS_EMAIL_ROUTING } from './payments/payments-emails.constants';
import { PROFILES_EMAIL_ROUTING } from './profiles/profiles-emails.constants';
import { SHIPPING_EMAIL_ROUTING } from './shipping/shipping-emails.constants';
import { SUBSCRIPTIONS_EMAIL_ROUTING } from './subscriptions/subscriptions-emails.constants';

/** Route of every email to a customer, `null` for a fixed recipient. */
export const BILLING_EMAIL_ROUTING: Readonly<Record<string, string | null>> = {
  ...CLOUD_ACCOUNTS_EMAIL_ROUTING,
  ...DNS_EMAIL_ROUTING,
  ...DOCUMENTS_EMAIL_ROUTING,
  ...DUNNING_EMAIL_ROUTING,
  ...INVOICES_EMAIL_ROUTING,
  ...OFFERS_EMAIL_ROUTING,
  ...PAYMENTS_EMAIL_ROUTING,
  ...PROFILES_EMAIL_ROUTING,
  ...SHIPPING_EMAIL_ROUTING,
  ...SUBSCRIPTIONS_EMAIL_ROUTING,
};
