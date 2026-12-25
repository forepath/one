import { applyProviderConfigFieldScopes } from '../../utils/provider-config-schema.utils';
import { BUILT_IN_PROVIDER_DEFAULTS } from '../../utils/provider-defaults.utils';
import { DIGITALOCEAN_ENV_DEFAULT_FIELDS } from '../../utils/provider-env-defaults.utils';
import { HOST_PROVISIONING_COMPATIBILITY_GROUP } from '../../utils/provider-selection.utils';
import { HOST_PROVIDER_CONFIG_PROPERTIES } from '../shared/host-provider-config.properties';

export const DIGITAL_OCEAN_PROVIDER_ID = 'digital-ocean';

/** Currency of the catalog prices returned by the provider API (`price_monthly`). */
export const DIGITAL_OCEAN_CATALOG_CURRENCY = 'USD';

export const DIGITAL_OCEAN_CONFIG_SCHEMA: Record<string, unknown> = {
  required: ['serverType', 'region', 'service'],
  basePriceFromField: 'serverType',
  properties: applyProviderConfigFieldScopes(
    {
      ...HOST_PROVIDER_CONFIG_PROPERTIES,
      serverType: {
        type: 'string',
        description: 'DigitalOcean droplet size (options and price from API)',
      },
      region: {
        type: 'string',
        description: 'DigitalOcean region',
        enum: ['ams3', 'blr1', 'fra1', 'lon1', 'nyc1', 'nyc3', 'sfo2', 'sfo3', 'sgp1', 'syd1', 'tor1'],
      },
    },
    ['serverType', 'region'],
  ),
};

export const DIGITAL_OCEAN_PROVIDER_METADATA = {
  id: DIGITAL_OCEAN_PROVIDER_ID,
  displayName: 'DigitalOcean',
  defaultRegion: BUILT_IN_PROVIDER_DEFAULTS['digital-ocean'].region,
  defaultServerType: BUILT_IN_PROVIDER_DEFAULTS['digital-ocean'].serverType,
  compatibilityGroup: HOST_PROVISIONING_COMPATIBILITY_GROUP,
  configSchema: DIGITAL_OCEAN_CONFIG_SCHEMA,
  envDefaultFields: DIGITALOCEAN_ENV_DEFAULT_FIELDS,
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
  accountScopedConfigKeys: [],
} as const;
