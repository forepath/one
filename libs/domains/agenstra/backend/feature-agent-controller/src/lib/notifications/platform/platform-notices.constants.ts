import { type AgenstraNoticeRule } from '@agenstra/notifications-api';

import type { AgentConfigEventType } from './platform-events.types';

/** Notices in the consoles. Events that are not listed only go to webhooks. */
export const PLATFORM_NOTICES = {
  'agent_config.sync_failed': {
    severity: 'danger',
    params: ['clientId', 'agentId', 'target', 'code'],
    audience: 'workspace',
  },
} satisfies Partial<Record<AgentConfigEventType, AgenstraNoticeRule>>;
