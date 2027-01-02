import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

export const SEARCH_SETTINGS = defineSettings('search', {
  /** The schedule of the job reads the value itself. */
  reindexInterval: {
    env: 'SEARCH_REINDEX_INTERVAL',
    type: 'duration',
    category: 'background_jobs',
    default: '15m',
    restartRequired: true,
    description: 'How often the search index is rebuilt from the database.',
  },
});
