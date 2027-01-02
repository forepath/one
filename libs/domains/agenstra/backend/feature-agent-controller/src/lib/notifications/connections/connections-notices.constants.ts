import { type AgenstraNoticeRule } from '@agenstra/notifications-api';

import type { ConnectionEventType } from './connections-events.types';

/** Notices in the consoles. Events that are not listed only go to webhooks. */
export const CONNECTIONS_NOTICES = {
  'connection.test_failed': { severity: 'danger', params: ['id', 'kind', 'provider'], audience: 'staff' },
} satisfies Partial<Record<ConnectionEventType, AgenstraNoticeRule>>;
