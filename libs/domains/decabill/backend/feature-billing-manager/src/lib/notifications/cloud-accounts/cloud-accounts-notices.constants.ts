import { eventKey, type EventNotice } from '@forepath/shared/backend/util-contributors';

import type { BillingNotificationEventType } from '../billing-notification.events';

const CUSTOMER_CLOUD_ACCOUNT_LOCKED_KEY = eventKey('customer_cloud_account.locked', 'customerCloudAccountId');
const CUSTOMER_CLOUD_ACCOUNT_INVALID_KEY = eventKey(
  'customer_cloud_account.verification_failed',
  'customerCloudAccountId',
);

/** Messages in the consoles. Events that are not listed only go to webhooks. */
export const CLOUD_ACCOUNTS_NOTICES = {
  // Customer cloud accounts (own provider credentials): names and codes only, never credentials.
  // Locked by staff, like suspended services; the unlock ends the notice.
  'customer_cloud_account.locked': {
    audience: 'customer',
    severity: 'warning',
    params: ['customerCloudAccountId', 'name', 'providerId'],
    resolveKey: CUSTOMER_CLOUD_ACCOUNT_LOCKED_KEY,
  },
  'customer_cloud_account.unlocked': {
    audience: 'customer',
    severity: 'success',
    params: ['customerCloudAccountId', 'name', 'providerId'],
    resolves: CUSTOMER_CLOUD_ACCOUNT_LOCKED_KEY,
  },
  'customer_cloud_account.verification_failed': {
    audience: 'customer',
    severity: 'danger',
    params: ['customerCloudAccountId', 'name', 'providerId', 'verificationErrorCode'],
    resolveKey: CUSTOMER_CLOUD_ACCOUNT_INVALID_KEY,
  },
  'customer_cloud_account.verified': {
    audience: 'customer',
    // Routine verifications stay quiet; a successful one ends a rejected-credentials problem.
    severity: () => null,
    params: ['customerCloudAccountId', 'name', 'providerId'],
    resolves: CUSTOMER_CLOUD_ACCOUNT_INVALID_KEY,
  },
} satisfies Partial<Record<BillingNotificationEventType, EventNotice>>;
