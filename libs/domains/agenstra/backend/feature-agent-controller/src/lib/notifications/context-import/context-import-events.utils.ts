import { type AgenstraEvent, toEventDate } from '@agenstra/notifications-api';

import type { ExternalImportConfigEntity } from '../../entities/external-import-config.entity';

/** Without the query, the keys of boards and spaces, and the text of the error. */
export const toImportConfigEvent = (config: ExternalImportConfigEntity): AgenstraEvent => ({
  clientId: config.clientId,
  data: {
    id: config.id,
    connectionId: config.atlassianConnectionId,
    provider: config.provider,
    importKind: config.importKind,
    clientId: config.clientId,
    enabled: config.enabled,
    lastRunAt: toEventDate(config.lastRunAt),
    hasError: !!config.lastError,
  },
});
