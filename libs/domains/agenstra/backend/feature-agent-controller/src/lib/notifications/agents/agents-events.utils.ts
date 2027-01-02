import { type AgenstraEvent, toEventDate } from '@agenstra/notifications-api';

import type { AgentRecord } from './agents-events.types';

/** Only named fields: after a creation the record also has the generated password of the environment. */
export const toAgentEvent = (clientId: string, agent: AgentRecord): AgenstraEvent => ({
  clientId,
  data: {
    id: agent.id,
    clientId,
    name: agent.name ?? null,
    description: agent.description ?? null,
    agentType: agent.agentType ?? null,
    isolationLevel: agent.isolation?.level ?? null,
    createdAt: toEventDate(agent.createdAt),
    updatedAt: toEventDate(agent.updatedAt),
  },
});
