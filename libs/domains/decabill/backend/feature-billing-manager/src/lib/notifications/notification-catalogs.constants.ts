import type { EventNotice } from '@forepath/shared/backend/util-contributors';
import type { EmailSubjectRegistry } from '@forepath/shared/backend/util-email';

import { ACCOUNTING_NOTICES } from './accounting/accounting-notices.constants';
import { CLOUD_ACCOUNTS_EMAIL_SUBJECTS } from './cloud-accounts/cloud-accounts-emails.constants';
import { CLOUD_ACCOUNTS_NOTICES } from './cloud-accounts/cloud-accounts-notices.constants';
import { DNS_EMAIL_SUBJECTS } from './dns/dns-emails.constants';
import { DNS_NOTICES } from './dns/dns-notices.constants';
import { DOCUMENTS_EMAIL_SUBJECTS } from './documents/documents-emails.constants';
import { DOCUMENTS_NOTICES } from './documents/documents-notices.constants';
import { DUNNING_EMAIL_SUBJECTS } from './dunning/dunning-emails.constants';
import { INVOICES_EMAIL_SUBJECTS } from './invoices/invoices-emails.constants';
import { INVOICES_NOTICES } from './invoices/invoices-notices.constants';
import { OFFERS_EMAIL_SUBJECTS } from './offers/offers-emails.constants';
import { OFFERS_NOTICES } from './offers/offers-notices.constants';
import { OUTPUT_NOTICES } from './output/output-notices.constants';
import { PAYMENTS_EMAIL_SUBJECTS } from './payments/payments-emails.constants';
import { PAYMENTS_NOTICES } from './payments/payments-notices.constants';
import { PLATFORM_NOTICES } from './platform/platform-notices.constants';
import { PROFILES_EMAIL_SUBJECTS } from './profiles/profiles-emails.constants';
import { SERVERS_NOTICES } from './servers/servers-notices.constants';
import { SHIPPING_EMAIL_SUBJECTS } from './shipping/shipping-emails.constants';
import { SUBSCRIPTIONS_EMAIL_SUBJECTS } from './subscriptions/subscriptions-emails.constants';
import { SUBSCRIPTIONS_NOTICES } from './subscriptions/subscriptions-notices.constants';

/** What the business areas bring, put together until each registers its own. */
export const BILLING_NOTICES: Readonly<Record<string, EventNotice>> = {
  ...ACCOUNTING_NOTICES,
  ...CLOUD_ACCOUNTS_NOTICES,
  ...DNS_NOTICES,
  ...DOCUMENTS_NOTICES,
  ...INVOICES_NOTICES,
  ...OFFERS_NOTICES,
  ...OUTPUT_NOTICES,
  ...PAYMENTS_NOTICES,
  ...PLATFORM_NOTICES,
  ...SERVERS_NOTICES,
  ...SUBSCRIPTIONS_NOTICES,
};

export const BILLING_EMAIL_SUBJECTS: EmailSubjectRegistry = {
  ...CLOUD_ACCOUNTS_EMAIL_SUBJECTS,
  ...DNS_EMAIL_SUBJECTS,
  ...DOCUMENTS_EMAIL_SUBJECTS,
  ...DUNNING_EMAIL_SUBJECTS,
  ...INVOICES_EMAIL_SUBJECTS,
  ...OFFERS_EMAIL_SUBJECTS,
  ...PAYMENTS_EMAIL_SUBJECTS,
  ...PROFILES_EMAIL_SUBJECTS,
  ...SHIPPING_EMAIL_SUBJECTS,
  ...SUBSCRIPTIONS_EMAIL_SUBJECTS,
};
