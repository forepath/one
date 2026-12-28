import { AwsClient } from './aws.client';
import { AzureClient } from './azure.client';
import { CloudProviderError } from './cloud-provider.error';
import type { CloudClientOptions, CloudProviderClient, CloudProviderId } from './cloud-provider.types';
import { DataforestClient } from './dataforest.client';
import { LinodeClient } from './linode.client';
import { VultrClient } from './vultr.client';

/** Names of the credential values per provider, as used in environment variables, settings and stored credentials. */
export const CLOUD_PROVIDER_CREDENTIAL_KEYS = {
  vultr: ['VULTR_API_KEY'],
  linode: ['LINODE_API_TOKEN'],
  aws: ['AWS_PROVISIONING_ACCESS_KEY_ID', 'AWS_PROVISIONING_SECRET_ACCESS_KEY'],
  azure: [
    'AZURE_PROVISIONING_TENANT_ID',
    'AZURE_PROVISIONING_CLIENT_ID',
    'AZURE_PROVISIONING_CLIENT_SECRET',
    'AZURE_PROVISIONING_SUBSCRIPTION_ID',
  ],
  dataforest: ['DATAFOREST_API_TOKEN', 'DATAFOREST_PROJECT_ID'],
} as const satisfies Record<CloudProviderId, readonly string[]>;

/** Client for one account. Exactly the given values are used; nothing is read from the environment. */
export function createCloudProviderClient(
  providerId: CloudProviderId,
  values: Readonly<Record<string, string | undefined>>,
  options?: CloudClientOptions,
): CloudProviderClient {
  const [first = '', second = '', third = '', fourth = ''] = CLOUD_PROVIDER_CREDENTIAL_KEYS[providerId].map((key) => {
    const value = values[key]?.trim();

    if (!value) {
      throw new CloudProviderError('credentials', `${key} is not set`);
    }

    return value;
  });

  switch (providerId) {
    case 'vultr':
      return new VultrClient({ apiKey: first }, options);
    case 'linode':
      return new LinodeClient({ apiToken: first }, options);
    case 'aws':
      return new AwsClient({ accessKeyId: first, secretAccessKey: second }, options);
    case 'azure':
      return new AzureClient(
        { tenantId: first, clientId: second, clientSecret: third, subscriptionId: fourth },
        options,
      );
    case 'dataforest':
      return new DataforestClient({ apiToken: first, projectId: second }, options);
  }
}
