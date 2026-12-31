import type { ProviderDetailDto } from '../../dto/provider-detail.dto';
import { getProviderEnvDefaultFields } from '../../utils/provider-env-defaults.utils';

/** Registrars can be combined on one service type, but never with server providers. */
export const DOMAIN_REGISTRAR_COMPATIBILITY_GROUP = 'domain-registrar';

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
