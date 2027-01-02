import { DOMAIN_REGISTRAR_COMPATIBILITY_GROUP } from './constants/domain-registrar.metadata.constants';
import { type ProviderDetailDto } from '../servers/provider-detail.dto';
import { getProviderEnvDefaultFields } from '../servers/provider-env-defaults.utils';

/** Metadata of a registrar in the provider registry. */
export function buildDomainRegistrarMetadata(providerId: string, displayName: string): ProviderDetailDto {
  return {
    id: providerId,
    displayName,
    serviceKind: 'domain',
    compatibilityGroup: DOMAIN_REGISTRAR_COMPATIBILITY_GROUP,
    configSchema: {
      required: [],
      properties: {
        domainTlds: {
          type: 'string',
          description: 'Domain endings customers can order, separated by commas (empty: all of the registrar)',
        },
      },
    },
    envDefaultFields: getProviderEnvDefaultFields(providerId),
    supportsAddons: true,
    supportsServerTypeUpgrade: false,
    supportsServerTypeDowngrade: false,
    supportsCustomerCloudAccounts: true,
  };
}
