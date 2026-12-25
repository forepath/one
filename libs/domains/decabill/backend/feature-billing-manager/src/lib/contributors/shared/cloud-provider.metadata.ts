import type { CloudProviderId } from '@forepath/shared/backend/util-cloud-providers';
import { getProviderLocationFallbackLabels } from '@forepath/shared/backend/util-provisioning-geography';

import type { ProviderDetailDto } from '../../dto/provider-detail.dto';
import { applyProviderConfigFieldScopes } from '../../utils/provider-config-schema.utils';
import { BUILT_IN_PROVIDER_DEFAULTS } from '../../utils/provider-defaults.utils';
import { getProviderEnvDefaultFields } from '../../utils/provider-env-defaults.utils';
import { HOST_PROVISIONING_COMPATIBILITY_GROUP } from '../../utils/provider-selection.utils';

import { HOST_PROVIDER_CONFIG_PROPERTIES } from './host-provider-config.properties';

/** Metadata shared by the server providers built on the cloud provider clients. */
export function buildCloudProviderMetadata(options: {
  providerId: CloudProviderId;
  displayName: string;
  /** Plan settings beyond server type and region. */
  extraProperties?: Record<string, Record<string, unknown>>;
  accountScopedConfigKeys?: readonly string[];
  supportsServerTypeDowngrade?: boolean;
}): ProviderDetailDto {
  const { providerId, displayName, extraProperties = {} } = options;
  const defaults = BUILT_IN_PROVIDER_DEFAULTS[providerId];

  return {
    id: providerId,
    displayName,
    compatibilityGroup: HOST_PROVISIONING_COMPATIBILITY_GROUP,
    configSchema: {
      required: ['serverType', 'region', 'service'],
      basePriceFromField: 'serverType',
      properties: applyProviderConfigFieldScopes(
        {
          ...HOST_PROVIDER_CONFIG_PROPERTIES,
          serverType: { type: 'string', description: `${displayName} server type (options and price from API)` },
          region: {
            type: 'string',
            description: `${displayName} region`,
            enum: Object.keys(getProviderLocationFallbackLabels(providerId)),
          },
          ...extraProperties,
        },
        ['serverType', 'region', ...Object.keys(extraProperties)],
      ),
    },
    defaultRegion: defaults.region,
    defaultServerType: defaults.serverType,
    envDefaultFields: getProviderEnvDefaultFields(providerId),
    supportsAddons: true,
    supportsServerTypeUpgrade: true,
    supportsServerTypeDowngrade: options.supportsServerTypeDowngrade !== false,
    // Servers get a public address and can fetch the user data from the billing API.
    supportsRemoteUserData: true,
    supportsNodeAgent: true,
    supportsOsImageSelection: true,
    supportsCustomerCloudAccounts: true,
    hasRegionalCatalog: true,
    accountScopedConfigKeys: options.accountScopedConfigKeys ?? [],
  };
}
