import { type AgenstraEvent, toEventDate } from '@agenstra/notifications-api';

import type { ConnectionEventRecord } from './connections-events.types';

/** Workspaces share connections, so the event belongs to none. Without credentials, addresses, label and test message. */
export const toConnectionEvent = (connection: ConnectionEventRecord): AgenstraEvent => ({
  data: {
    id: connection.id,
    kind: connection.kind,
    provider: connection.provider,
    lastTestStatus: connection.lastTestStatus ?? null,
    lastTestedAt: toEventDate(connection.lastTestedAt),
  },
});
