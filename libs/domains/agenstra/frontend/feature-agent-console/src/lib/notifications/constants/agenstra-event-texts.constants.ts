import type { WebhookEventTexts } from '@forepath/notification-delivery-api';

import { agentTasksEventTexts } from '../agent-tasks/agent-tasks-event-texts.labels';
import { agentsEventTexts } from '../agents/agents-event-texts.labels';
import { chatEventTexts } from '../chat/chat-event-texts.labels';
import { connectionsEventTexts } from '../connections/connections-event-texts.labels';
import { contextImportEventTexts } from '../context-import/context-import-event-texts.labels';
import { deploymentsEventTexts } from '../deployments/deployments-event-texts.labels';
import { egressEventTexts } from '../egress/egress-event-texts.labels';
import { environmentsEventTexts } from '../environments/environments-event-texts.labels';
import { graphsEventTexts } from '../graphs/graphs-event-texts.labels';
import { identityEventTexts } from '../identity/identity-event-texts.labels';
import { knowledgeEventTexts } from '../knowledge/knowledge-event-texts.labels';
import { platformEventTexts } from '../platform/platform-event-texts.labels';
import { provisioningEventTexts } from '../provisioning/provisioning-event-texts.labels';
import { ticketsEventTexts } from '../tickets/tickets-event-texts.labels';
import { workspacesEventTexts } from '../workspaces/workspaces-event-texts.labels';

/** Names of the events for the webhooks page, until each area registers its own. */
export const AGENSTRA_EVENT_TEXTS: readonly (() => WebhookEventTexts)[] = [
  agentTasksEventTexts,
  agentsEventTexts,
  chatEventTexts,
  connectionsEventTexts,
  contextImportEventTexts,
  deploymentsEventTexts,
  egressEventTexts,
  environmentsEventTexts,
  graphsEventTexts,
  identityEventTexts,
  knowledgeEventTexts,
  platformEventTexts,
  provisioningEventTexts,
  ticketsEventTexts,
  workspacesEventTexts,
];
