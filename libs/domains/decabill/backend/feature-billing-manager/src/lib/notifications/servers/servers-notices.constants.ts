import { eventKey, type EventNotice } from '@forepath/shared/backend/util-contributors';

import type { BillingNotificationEventType } from '../billing-notification.events';

const NODE_AGENT_OFFLINE_KEY = eventKey('node_agent.offline', 'nodeAgentId');
const NODE_AGENT: EventNotice['params'] = [
  'nodeAgentId',
  ['itemId', 'subscriptionItemId'],
  'subscriptionId',
  'hostname',
];

/** Messages in the consoles. Events that are not listed only go to webhooks. */
export const SERVERS_NOTICES = {
  'node_agent.offline': {
    audience: 'staff',
    severity: 'warning',
    params: NODE_AGENT,
    resolveKey: NODE_AGENT_OFFLINE_KEY,
  },
  'node_agent.online': {
    audience: 'staff',
    severity: 'success',
    params: NODE_AGENT,
    resolves: NODE_AGENT_OFFLINE_KEY,
  },
  'node_action.failed': {
    audience: 'staff',
    severity: 'danger',
    params: [...NODE_AGENT, 'actionId', 'purpose', 'exitCode'],
  },
} satisfies Partial<Record<BillingNotificationEventType, EventNotice>>;
