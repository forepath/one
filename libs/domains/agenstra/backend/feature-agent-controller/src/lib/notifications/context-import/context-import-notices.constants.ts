import { type AgenstraNoticeRule, noticeKey, textOf } from '@agenstra/notifications-api';

import type { ImportConfigEventType } from './context-import-events.types';

const IMPORT_PARAMS = ['id', 'connectionId', 'provider', 'importKind', 'clientId'];
const IMPORT_KEY = noticeKey('import_config.run_failed', 'id');

/** Notices in the consoles. Events that are not listed only go to webhooks. */
export const CONTEXT_IMPORT_NOTICES = {
  // The linked page is only for administrators
  'import_config.run_failed': {
    severity: 'danger',
    params: IMPORT_PARAMS,
    audience: 'staff',
    // Imports of the schedule try again every few minutes
    limit: {
      key: (_clientId, data) => `import_config.run_failed:${textOf(data, 'id')}`,
      events: 1,
      windowMs: 3_600_000,
    },
    resolveKey: IMPORT_KEY,
  },
  // Routine, unless it failed before
  'import_config.run_completed': {
    severity: 'success',
    params: IMPORT_PARAMS,
    audience: 'staff',
    resolves: IMPORT_KEY,
    recoveryOnly: true,
  },
} satisfies Partial<Record<ImportConfigEventType, AgenstraNoticeRule>>;
