import type { AgenstraEvent } from '@agenstra/notifications-api';

import type { GraphBuildFailure } from './graphs-events.types';

/** Without the text of the error, it can contain names of hosts. */
export const toGraphBuildFailedEvent = ({ clientId, scope, failedAt }: GraphBuildFailure): AgenstraEvent => ({
  clientId,
  data: { clientId, scope, failedAt },
});
