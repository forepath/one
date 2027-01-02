import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

/** The loader for packages reads this variable itself. */
export const INSTALLED_PROVIDERS_VARIABLE = 'DYNAMIC_PROVISIONING_PROVIDERS';

/**
 * Without categories. The category `provisioning` of the settings page contains the credentials of the clouds, which
 * the contributors bring along.
 */
export const PROVISIONING_SETTINGS = defineSettings('provisioning', {
  oidcIssuer: {
    env: 'OIDC_ISSUER',
    type: 'text',
    description: 'OpenID provider for new servers that name none of their own.',
  },
  installedProviders: {
    env: INSTALLED_PROVIDERS_VARIABLE,
    type: 'list',
    description: 'Packages with further clouds for new servers, separated by commas.',
  },
});
