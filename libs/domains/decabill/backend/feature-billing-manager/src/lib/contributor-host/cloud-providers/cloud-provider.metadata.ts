import {
  applyProviderConfigFieldScopes,
  HOST_PROVISIONING_COMPATIBILITY_GROUP,
  type ProviderDetailDto,
} from '@forepath/decabill/backend/util-contributor-host';
import type { CloudProvider } from '@forepath/shared/backend/util-cloud-providers';

import { HOST_PROVIDER_CONFIG_PROPERTIES } from '../../contributors/shared/host-provider-config.properties';

/** What the console and the orders need to know about a cloud. */
export function buildCloudProviderMetadata(
  providerId: string,
  displayName: string,
  provider: CloudProvider,
): ProviderDetailDto {
  const { credentials, defaults, locations, locationSetting = 'region', planSettings = {} } = provider;
  const extraProperties = Object.fromEntries(
    Object.entries(planSettings).map(([name, { type, default: value, description }]) => [
      name,
      { type, ...(value === undefined ? {} : { default: value }), description },
    ]),
  );

  return {
    id: providerId,
    displayName,
    compatibilityGroup: HOST_PROVISIONING_COMPATIBILITY_GROUP,
    configSchema: {
      required: ['serverType', locationSetting, 'service'],
      basePriceFromField: 'serverType',
      properties: applyProviderConfigFieldScopes(
        {
          ...HOST_PROVIDER_CONFIG_PROPERTIES,
          serverType: { type: 'string', description: `${displayName} server type (options and price from API)` },
          [locationSetting]: {
            type: 'string',
            description: `${displayName} ${locationSetting}`,
            enum: Object.keys(locations),
          },
          ...extraProperties,
        },
        ['serverType', locationSetting, ...Object.keys(extraProperties)],
      ),
    },
    defaultRegion: defaults.location,
    defaultServerType: defaults.serverType,
    envDefaultFields: credentials.map(({ key, label, secret }) => ({
      envKey: key,
      label,
      sensitive: secret,
      type: 'string',
      required: true,
    })),
    supportsAddons: true,
    supportsServerTypeUpgrade: true,
    supportsServerTypeDowngrade: provider.growsOnly !== true,
    // Servers get a public address and can fetch the user data from the billing API.
    supportsRemoteUserData: true,
    supportsNodeAgent: true,
    supportsOsImageSelection: true,
    supportsCustomerCloudAccounts: true,
    hasRegionalCatalog: provider.hasOneCatalog !== true,
    accountScopedConfigKeys: Object.keys(planSettings).filter((name) => planSettings[name].perAccount),
  };
}
