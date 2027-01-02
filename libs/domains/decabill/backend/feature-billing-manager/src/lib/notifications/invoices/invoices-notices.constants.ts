import type { EventNotice } from '@forepath/shared/backend/util-contributors';

import type { BillingNotificationEventType } from '../billing-notification.events';

const INVOICE: EventNotice['params'] = [
  ['invoiceId', 'id'],
  'invoiceNumber',
  'subscriptionId',
  'currency',
  'totalGross',
  'balanceDue',
];

/** Messages in the consoles. Events that are not listed only go to webhooks. */
export const INVOICES_NOTICES = {
  'invoice.issued': { audience: 'customer', severity: 'info', params: INVOICE },
} satisfies Partial<Record<BillingNotificationEventType, EventNotice>>;
