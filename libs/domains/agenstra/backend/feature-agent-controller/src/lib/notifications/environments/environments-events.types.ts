import type { ENVIRONMENT_VARIABLE_EVENTS } from './environments-events.constants';

export type EnvironmentVariableEventType = (typeof ENVIRONMENT_VARIABLE_EVENTS)[number];

/** Name of a variable, never its value. After a deletion only the ids are left. */
export interface EnvironmentVariableRecord {
  id: string;
  agentId: string;
  variable?: string | null;
  createdAt?: string | Date | null;
  updatedAt?: string | Date | null;
}
