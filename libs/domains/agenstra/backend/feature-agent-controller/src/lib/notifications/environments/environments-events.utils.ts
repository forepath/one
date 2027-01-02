import { type AgenstraEvent, toEventDate } from '@agenstra/notifications-api';

import type { EnvironmentVariableRecord } from './environments-events.types';

/** Without the value of the variable. */
export const toEnvironmentVariableEvent = (clientId: string, record: EnvironmentVariableRecord): AgenstraEvent => ({
  clientId,
  data: {
    id: record.id,
    agentId: record.agentId,
    variable: record.variable ?? null,
    createdAt: toEventDate(record.createdAt),
    updatedAt: toEventDate(record.updatedAt),
  },
});
