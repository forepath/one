import { type AgenstraNoticeRule, textOf } from '@agenstra/notifications-api';

import type { AgentChatEventType, ChatPlanEventType } from './chat-events.types';

const PLAN_PARAMS = ['id', 'clientId', 'agentId', 'chatId', 'status', 'phase', 'failureCode'];

/** Notices in the consoles. Events that are not listed only go to webhooks. */
export const CHAT_NOTICES = {
  'chat_plan.executed': { severity: 'success', params: PLAN_PARAMS, audience: { initiator: 'createdByUserId' } },
  'chat_plan.failed': { severity: 'danger', params: PLAN_PARAMS, audience: { initiator: 'createdByUserId' } },
  'agent.session_failed': {
    severity: 'danger',
    params: ['agentId', 'code'],
    audience: 'workspace',
    limit: {
      key: (clientId, data) => `agent.session_failed:${clientId ?? ''}:${textOf(data, 'agentId')}`,
      events: 3,
      windowMs: 600_000,
    },
  },
} satisfies Partial<Record<AgentChatEventType | ChatPlanEventType, AgenstraNoticeRule>>;
