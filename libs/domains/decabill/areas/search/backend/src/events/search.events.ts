import { event } from '@forepath/shared/backend/util-contributors';

import {
  SearchDocumentSyncFailedPayload,
  SearchReindexCompletedPayload,
  SearchReindexFailedPayload,
  SearchReindexStartedPayload,
} from '../dto/search-events.dto';

export const SEARCH_EVENT_TYPES = {
  reindexStarted: 'search.reindex.started',
  reindexCompleted: 'search.reindex.completed',
  reindexFailed: 'search.reindex.failed',
  documentSyncFailed: 'search.document.sync_failed',
} as const;

const shared = { scope: 'billing:admin', webhook: true } as const;

/** The scheduled rebuild runs every 15 minutes, so only its failure is shown in the consoles. */
export const SEARCH_EVENTS = [
  event(SEARCH_EVENT_TYPES.reindexStarted, { payload: SearchReindexStartedPayload, ...shared }),
  event(SEARCH_EVENT_TYPES.reindexCompleted, { payload: SearchReindexCompletedPayload, ...shared }),
  event(SEARCH_EVENT_TYPES.reindexFailed, {
    payload: SearchReindexFailedPayload,
    ...shared,
    notice: { audience: 'staff', severity: 'danger', params: [] },
  }),
  event(SEARCH_EVENT_TYPES.documentSyncFailed, { payload: SearchDocumentSyncFailedPayload, ...shared }),
];
