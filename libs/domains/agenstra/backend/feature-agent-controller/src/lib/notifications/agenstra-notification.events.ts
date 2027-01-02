import { PROVIDER_NOTICE_EVENTS } from '@agenstra/notifications-api';
import { IDENTITY_NOTIFICATION_EVENTS } from '@forepath/identity/backend';
import {
  ACTION_CENTER_NOTIFICATION_EVENTS,
  APPLICATION_NOTIFICATION_EVENTS,
  SEARCH_NOTIFICATION_EVENTS,
} from '@forepath/shared/backend';

import { AGENT_TASK_EVENTS } from './agent-tasks/agent-tasks-events.constants';
import { AGENT_EVENTS } from './agents/agents-events.constants';
import {
  AGENT_CHAT_EVENTS,
  ATTACHMENT_EVENTS,
  CHAT_MESSAGE_EVENTS,
  CHAT_PLAN_EVENTS,
  CHAT_SESSION_EVENTS,
} from './chat/chat-events.constants';
import { CONNECTION_EVENTS } from './connections/connections-events.constants';
import { IMPORT_CONFIG_EVENTS } from './context-import/context-import-events.constants';
import { DEPLOYMENT_EVENTS } from './deployments/deployments-events.constants';
import { EGRESS_EVENTS } from './egress/egress-events.constants';
import { ENVIRONMENT_VARIABLE_EVENTS } from './environments/environments-events.constants';
import { GRAPH_EVENTS } from './graphs/graphs-events.constants';
import { KNOWLEDGE_EVENTS } from './knowledge/knowledge-events.constants';
import { AGENT_CONFIG_EVENTS, SETTING_EVENTS } from './platform/platform-events.constants';
import { PROVISIONING_EVENTS } from './provisioning/provisioning-events.constants';
import { AUTONOMY_EVENTS, TICKET_AUTOMATION_RUN_EVENTS, TICKET_EVENTS } from './tickets/tickets-events.constants';
import { CLIENT_EVENTS, CREATION_ISOLATION_EVENTS, ISOLATION_EVENTS } from './workspaces/workspaces-events.constants';

/**
 * Names of all events that webhooks can subscribe to, in the order of the list in the console. They follow
 * `WEBHOOK_EVENT_TYPE_PATTERN` (`<resource>[.<child>].<action>`). Endpoints store them, so a new name needs a migration
 * of `webhook_endpoints.subscribed_events`.
 */
export const AGENSTRA_NOTIFICATION_EVENTS = [
  ...IDENTITY_NOTIFICATION_EVENTS,
  ...CLIENT_EVENTS,
  ...PROVISIONING_EVENTS,
  ...TICKET_EVENTS,
  ...DEPLOYMENT_EVENTS,
  ...AGENT_TASK_EVENTS,
  ...TICKET_AUTOMATION_RUN_EVENTS,
  ...ATTACHMENT_EVENTS,
  ...KNOWLEDGE_EVENTS,
  ...CHAT_MESSAGE_EVENTS,
  ...AGENT_EVENTS,
  ...AUTONOMY_EVENTS,
  ...AGENT_CHAT_EVENTS,
  ...AGENT_CONFIG_EVENTS,
  ...EGRESS_EVENTS,
  ...ISOLATION_EVENTS,
  ...CREATION_ISOLATION_EVENTS,
  ...ENVIRONMENT_VARIABLE_EVENTS,
  ...CHAT_SESSION_EVENTS,
  // The identity library publishes them through the same port as the events of users
  'client_user.created',
  'client_user.deleted',
  ...CONNECTION_EVENTS,
  ...IMPORT_CONFIG_EVENTS,
  ...CHAT_PLAN_EVENTS,
  ...GRAPH_EVENTS,
  ...SETTING_EVENTS,
  ...PROVIDER_NOTICE_EVENTS,
  ...APPLICATION_NOTIFICATION_EVENTS,
  ...ACTION_CENTER_NOTIFICATION_EVENTS,
  ...SEARCH_NOTIFICATION_EVENTS,
] as const;

export type AgenstraNotificationEventType = (typeof AGENSTRA_NOTIFICATION_EVENTS)[number];
