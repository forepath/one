import { type AgenstraNoticeRule, noticeKey, textOf } from '@agenstra/notifications-api';

import type { EgressEventType } from './egress-events.types';

const POLICY_KEY = noticeKey('egress.policy_failed', 'agentId');

/** Notices in the consoles. Events that are not listed only go to webhooks. */
export const EGRESS_NOTICES = {
  'egress.blocked': {
    severity: 'warning',
    params: ['agentId', 'kind', 'decision', 'host', 'count', 'omittedDecisions'],
    audience: 'workspace',
    limit: {
      key: (clientId, data) => `egress.blocked:${clientId ?? ''}:${textOf(data, 'agentId')}`,
      events: 3,
      windowMs: 600_000,
    },
  },
  'egress.guard_failed': { severity: 'danger', params: ['agentId'], audience: 'workspace' },
  'egress.policy_failed': {
    severity: 'danger',
    params: ['agentId', 'mode', 'revision'],
    audience: 'workspace',
    resolveKey: POLICY_KEY,
  },
  // Routine, unless it failed for this environment before
  'egress.policy_applied': {
    severity: 'success',
    params: ['agentId', 'mode', 'revision'],
    audience: 'workspace',
    resolves: POLICY_KEY,
    recoveryOnly: true,
  },
} satisfies Partial<Record<EgressEventType, AgenstraNoticeRule>>;
