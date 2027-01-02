import { type AgenstraNoticeRule } from '@agenstra/notifications-api';

import type { GraphEventType } from './graphs-events.types';

/** Notices in the consoles. Events that are not listed only go to webhooks. */
export const GRAPHS_NOTICES = {
  'graph.build_failed': { severity: 'warning', params: ['clientId', 'scope'], audience: 'workspace' },
} satisfies Partial<Record<GraphEventType, AgenstraNoticeRule>>;
