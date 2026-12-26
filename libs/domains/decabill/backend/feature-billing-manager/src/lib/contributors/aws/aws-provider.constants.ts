import { buildCloudProviderMetadata } from '../shared/cloud-provider.metadata';

export const AWS_PROVIDER_ID = 'aws';

/** Currency of the catalog prices. */
export const AWS_CATALOG_CURRENCY = 'USD';

export const AWS_PROVIDER_METADATA = buildCloudProviderMetadata({
  providerId: AWS_PROVIDER_ID,
  displayName: 'AWS',
  extraProperties: {
    diskSizeGb: {
      type: 'number',
      default: 32,
      description: 'System disk size in GB, included in the base price (default 32)',
    },
    subnetId: { type: 'string', description: 'Optional subnet ID (default VPC when empty)' },
    securityGroupId: {
      type: 'string',
      description: 'Optional security group ID (a group that allows all inbound traffic is created when empty)',
    },
  },
  accountScopedConfigKeys: ['subnetId', 'securityGroupId'],
});
