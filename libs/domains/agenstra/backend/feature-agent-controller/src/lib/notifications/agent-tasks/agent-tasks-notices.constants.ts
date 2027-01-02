import { type AgenstraNoticeRule, noticeKey, textOf } from '@agenstra/notifications-api';

import type { AgentTaskEventType } from './agent-tasks-events.types';

const RUN_KEY = noticeKey('agent_task_run.failed', 'taskId');

/** Notices in the consoles. Events that are not listed only go to webhooks. */
export const AGENT_TASKS_NOTICES = {
  'agent_task_run.completed': {
    // Successes of the schedule are routine. Failures and runs that somebody started are not
    severity: (data) =>
      textOf(data, 'status') === 'failed'
        ? 'danger'
        : textOf(data, 'status') === 'succeeded' && textOf(data, 'trigger') === 'manual'
          ? 'success'
          : null,
    params: ['id', 'taskId', 'clientId', 'agentId', 'trigger', 'status'],
    audience: 'workspace',
    // A failure stays open until a later run of the same task succeeds, also one of the schedule
    resolveKey: (data) => (textOf(data, 'status') === 'failed' ? RUN_KEY(data) : null),
    resolves: (data) => (textOf(data, 'status') === 'succeeded' ? RUN_KEY(data) : null),
    recovery: 'success',
  },
  'agent_handoff.delivery_failed': {
    severity: 'danger',
    params: ['id', 'clientId', 'sourceAgentId', 'targetAgentId', 'sourceChatId', 'targetChatId', 'deliveryAttempts'],
    audience: 'workspace',
  },
} satisfies Partial<Record<AgentTaskEventType, AgenstraNoticeRule>>;
