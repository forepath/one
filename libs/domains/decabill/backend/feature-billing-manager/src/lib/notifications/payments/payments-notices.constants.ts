import { eventKey, type EventNotice } from '@forepath/shared/backend/util-contributors';

import type { BillingNotificationEventType } from '../billing-notification.events';

const PAYMENT_FAILED_KEY = eventKey('payment.failed', 'id');
const INVOICE: EventNotice['params'] = [
  ['invoiceId', 'id'],
  'invoiceNumber',
  'subscriptionId',
  'currency',
  'totalGross',
  'balanceDue',
];

/** Messages in the consoles. Events that are not listed only go to webhooks. */
export const PAYMENTS_NOTICES = {
  // Payments and documents.
  'payment.succeeded': {
    audience: 'customer',
    severity: 'success',
    params: INVOICE,
    resolves: PAYMENT_FAILED_KEY,
  },
  'payment.failed': {
    audience: 'customer',
    severity: 'danger',
    params: INVOICE,
    resolveKey: PAYMENT_FAILED_KEY,
  },
} satisfies Partial<Record<BillingNotificationEventType, EventNotice>>;
