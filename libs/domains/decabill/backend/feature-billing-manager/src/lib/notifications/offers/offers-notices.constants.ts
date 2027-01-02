import type { EventNotice } from '@forepath/shared/backend/util-contributors';

import type { BillingNotificationEventType } from '../billing-notification.events';

/** Messages in the consoles. Events that are not listed only go to webhooks. */
export const OFFERS_NOTICES = {
  'offer.sent': { audience: 'customer', severity: 'info', params: ['offerId', 'offerNumber', 'channel'] },
} satisfies Partial<Record<BillingNotificationEventType, EventNotice>>;
