import { buildCloudProviderMetadata } from '../shared/cloud-provider.metadata';

export const AZURE_PROVIDER_ID = 'azure';

/** Currency of the catalog prices. */
export const AZURE_CATALOG_CURRENCY = 'EUR';

export const AZURE_PROVIDER_METADATA = buildCloudProviderMetadata({
  providerId: AZURE_PROVIDER_ID,
  displayName: 'Azure',
  extraProperties: {
    diskSizeGb: {
      type: 'number',
      default: 32,
      description: 'System disk size in GB, included in the base price (default 32)',
    },
    networkSecurityGroupId: {
      type: 'string',
      description:
        'Optional resource ID of a network security group (a group that allows all inbound traffic is created when empty)',
    },
  },
  accountScopedConfigKeys: ['networkSecurityGroupId'],
});
