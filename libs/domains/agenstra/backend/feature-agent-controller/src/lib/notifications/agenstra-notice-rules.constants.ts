import type { AgenstraNoticeRules } from '@agenstra/notifications-api';

import { AGENT_TASKS_NOTICES } from './agent-tasks/agent-tasks-notices.constants';
import { CHAT_NOTICES } from './chat/chat-notices.constants';
import { CONNECTIONS_NOTICES } from './connections/connections-notices.constants';
import { CONTEXT_IMPORT_NOTICES } from './context-import/context-import-notices.constants';
import { DEPLOYMENTS_NOTICES } from './deployments/deployments-notices.constants';
import { EGRESS_NOTICES } from './egress/egress-notices.constants';
import { GRAPHS_NOTICES } from './graphs/graphs-notices.constants';
import { PLATFORM_NOTICES } from './platform/platform-notices.constants';
import { PROVISIONING_NOTICES } from './provisioning/provisioning-notices.constants';
import { TICKETS_NOTICES } from './tickets/tickets-notices.constants';
import { WORKSPACES_NOTICES } from './workspaces/workspaces-notices.constants';

/** Which events become notices in the consoles. Each area has its own rules, they move with it. */
export const AGENSTRA_NOTICE_RULES: AgenstraNoticeRules = {
  ...AGENT_TASKS_NOTICES,
  ...CHAT_NOTICES,
  ...CONNECTIONS_NOTICES,
  ...CONTEXT_IMPORT_NOTICES,
  ...DEPLOYMENTS_NOTICES,
  ...EGRESS_NOTICES,
  ...GRAPHS_NOTICES,
  ...PLATFORM_NOTICES,
  ...PROVISIONING_NOTICES,
  ...TICKETS_NOTICES,
  ...WORKSPACES_NOTICES,
};
