import type { EventNotice } from '@forepath/shared/backend/util-contributors';

import type { BillingNotificationEventType } from '../billing-notification.events';

/** Messages in the consoles. Events that are not listed only go to webhooks. */
export const OUTPUT_NOTICES = {
  'spool_job.failed': {
    audience: 'staff',
    severity: 'danger',
    params: ['spoolJobId', 'kind', 'outputTarget', 'documentType', 'documentId', 'attempts', 'errorCode'],
  },
} satisfies Partial<Record<BillingNotificationEventType, EventNotice>>;
