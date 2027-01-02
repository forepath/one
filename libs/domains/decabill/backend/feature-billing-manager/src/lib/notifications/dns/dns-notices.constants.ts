import { eventKey, type EventNotice } from '@forepath/shared/backend/util-contributors';

import type { BillingNotificationEventType } from '../billing-notification.events';

const CUSTOMER_DNS_ACCOUNT_LOCKED_KEY = eventKey('customer_dns_account.locked', 'customerDnsAccountId');
const CUSTOMER_DNS_ACCOUNT_INVALID_KEY = eventKey('customer_dns_account.verification_failed', 'customerDnsAccountId');

/** Messages in the consoles. Events that are not listed only go to webhooks. */
export const DNS_NOTICES = {
  // Domains of customers (name only); adding, changing and deleting is confirmed by the console itself.
  'dns_zone.activated': { audience: 'customer', severity: 'success', params: [['zoneId', 'id'], 'name'] },
  // Own DNS accounts of customers, like the cloud accounts: names and codes only, never credentials.
  // Locked by staff, like suspended services; the unlock ends the notice.
  'customer_dns_account.locked': {
    audience: 'customer',
    severity: 'warning',
    params: ['customerDnsAccountId', 'name', 'providerType'],
    resolveKey: CUSTOMER_DNS_ACCOUNT_LOCKED_KEY,
  },
  'customer_dns_account.unlocked': {
    audience: 'customer',
    severity: 'success',
    params: ['customerDnsAccountId', 'name', 'providerType'],
    resolves: CUSTOMER_DNS_ACCOUNT_LOCKED_KEY,
  },
  'customer_dns_account.verification_failed': {
    audience: 'customer',
    severity: 'danger',
    params: ['customerDnsAccountId', 'name', 'providerType', 'verificationErrorCode'],
    resolveKey: CUSTOMER_DNS_ACCOUNT_INVALID_KEY,
  },
  'customer_dns_account.verified': {
    audience: 'customer',
    severity: () => null,
    params: ['customerDnsAccountId', 'name', 'providerType'],
    resolves: CUSTOMER_DNS_ACCOUNT_INVALID_KEY,
  },
} satisfies Partial<Record<BillingNotificationEventType, EventNotice>>;
