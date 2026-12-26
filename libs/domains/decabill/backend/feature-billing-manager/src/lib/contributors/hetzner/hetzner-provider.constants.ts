import { applyProviderConfigFieldScopes } from '../../utils/provider-config-schema.utils';
import { BUILT_IN_PROVIDER_DEFAULTS } from '../../utils/provider-defaults.utils';
import { HETZNER_ENV_DEFAULT_FIELDS } from '../../utils/provider-env-defaults.utils';
import { HOST_PROVISIONING_COMPATIBILITY_GROUP } from '../../utils/provider-selection.utils';
import { HOST_PROVIDER_CONFIG_PROPERTIES } from '../shared/host-provider-config.properties';

export const HETZNER_PROVIDER_ID = 'hetzner';

/** Currency of the catalog prices returned by the provider API (`prices[].price_monthly.gross`). */
export const HETZNER_CATALOG_CURRENCY = 'EUR';

export const HETZNER_CONFIG_SCHEMA: Record<string, unknown> = {
  required: ['serverType', 'location', 'service'],
  basePriceFromField: 'serverType',
  properties: applyProviderConfigFieldScopes(
    {
      ...HOST_PROVIDER_CONFIG_PROPERTIES,
      serverType: {
        type: 'string',
        description: 'Hetzner server type (options and price from API)',
      },
      location: {
        type: 'string',
        description: 'Hetzner location',
        enum: ['fsn1', 'nbg1', 'hel1', 'ash', 'hil', 'sgp'],
      },
      firewallId: { type: 'number', description: 'Optional firewall ID to attach to server' },
    },
    ['serverType', 'location', 'firewallId'],
  ),
};

export const HETZNER_PROVIDER_METADATA = {
  id: HETZNER_PROVIDER_ID,
  displayName: 'Hetzner',
  defaultRegion: BUILT_IN_PROVIDER_DEFAULTS.hetzner.region,
  defaultServerType: BUILT_IN_PROVIDER_DEFAULTS.hetzner.serverType,
  compatibilityGroup: HOST_PROVISIONING_COMPATIBILITY_GROUP,
  configSchema: HETZNER_CONFIG_SCHEMA,
  envDefaultFields: HETZNER_ENV_DEFAULT_FIELDS,
  supportsAddons: true,
  supportsServerTypeUpgrade: true,
  supportsServerTypeDowngrade: true,
  // Servers get a public network interface by default and can fetch the user data from the billing API.
  supportsRemoteUserData: true,
  supportsNodeAgent: true,
  // OS image catalog via getOsImages; the chosen image is passed to provision().
  supportsOsImageSelection: true,
  // Customers may run services in their own account (credentials verified through verifyCredentials).
  supportsCustomerCloudAccounts: true,
  accountScopedConfigKeys: ['firewallId'],
} as const;
