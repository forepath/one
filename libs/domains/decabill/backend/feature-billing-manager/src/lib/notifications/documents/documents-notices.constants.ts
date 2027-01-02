import type { EventNotice } from '@forepath/shared/backend/util-contributors';

import type { BillingNotificationEventType } from '../billing-notification.events';

/** Messages in the consoles. Events that are not listed only go to webhooks. */
export const DOCUMENTS_NOTICES = {
  'document.party.invited': {
    audience: 'signer',
    severity: 'info',
    params: ['documentId', 'number', 'partyId', 'roleKey', 'action'],
  },
  'document.completed': { audience: 'customer', severity: 'success', params: ['documentId', 'number'] },
} satisfies Partial<Record<BillingNotificationEventType, EventNotice>>;
