import {
  cloudPlanInput,
  cloudProvider,
  createCloudProviderClient,
} from '@forepath/shared/backend/util-cloud-providers';

import { AzureClient } from '../clients/azure.client';

import { AZURE_PROVIDER } from './azure.provider';

describe('AZURE_PROVIDER', () => {
  it('is a complete provider with its own client', () => {
    expect(cloudProvider.validate?.(AZURE_PROVIDER, {} as never)).toBeNull();
    expect(AZURE_PROVIDER.client).toBe(AzureClient);
    expect(AZURE_PROVIDER.currency).toBe('EUR');
  });

  it('marks exactly the secret credentials as secret', () => {
    expect(AZURE_PROVIDER.credentials.filter(({ secret }) => secret).map(({ key }) => key)).toEqual([
      'AZURE_PROVISIONING_CLIENT_SECRET',
    ]);
  });

  it('has a name of its own for the security group, so a plan can offer AWS too', () => {
    expect(cloudPlanInput(AZURE_PROVIDER, { networkSecurityGroupId: 'nsg', securityGroupId: 'sg-1' })).toEqual({
      diskSizeGb: undefined,
      securityGroupId: 'nsg',
    });
  });

  it('refuses credentials that are no ids', () => {
    expect(() =>
      createCloudProviderClient(AZURE_PROVIDER, {
        AZURE_PROVISIONING_TENANT_ID: 'x',
        AZURE_PROVISIONING_CLIENT_ID: 'x',
        AZURE_PROVISIONING_CLIENT_SECRET: 'x',
        AZURE_PROVISIONING_SUBSCRIPTION_ID: 'x',
      }),
    ).toThrow('Invalid Azure tenant ID');
  });
});
