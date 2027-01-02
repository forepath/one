import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import { ATLASSIAN_KEY } from './atlassian.constants';

export const ATLASSIAN_SETTINGS = defineSettings(ATLASSIAN_KEY, {
  importDisabled: {
    env: 'ATLASSIAN_IMPORT_DISABLED',
    type: 'boolean',
    default: false,
    category: 'context_import',
    description: 'Skips the imports from Jira and Confluence. Connections can still be changed and tested.',
  },
});
