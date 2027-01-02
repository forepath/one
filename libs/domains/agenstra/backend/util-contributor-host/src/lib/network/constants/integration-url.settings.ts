import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

/** Without a category, so only the environment counts and the values are not on the settings page. */
export const INTEGRATION_URL_SETTINGS = defineSettings('agenstra-integration-urls', {
  allowedInternalHosts: {
    env: 'INTEGRATION_ALLOWED_INTERNAL_HOSTS',
    type: 'string',
    description:
      'Integration hosts (comma-separated, or `*`) that may have private or loopback addresses: self-hosted Jenkins, ' +
      'GitLab, GitHub Enterprise, Jira and Confluence.',
  },
  nodeEnvironment: {
    env: 'NODE_ENV',
    type: 'string',
    description: 'With `test`, host names are not resolved.',
  },
});
