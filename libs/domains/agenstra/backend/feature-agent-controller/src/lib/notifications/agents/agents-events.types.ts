import type { AGENT_EVENTS } from './agents-events.constants';

export type AgentEventType = (typeof AGENT_EVENTS)[number];

/** An environment as the agent manager reports it. After a deletion only the id is left. */
export interface AgentRecord {
  id: string;
  name?: string | null;
  description?: string | null;
  agentType?: string | null;
  isolation?: { level?: string | null } | null;
  createdAt?: string | Date | null;
  updatedAt?: string | Date | null;
}
