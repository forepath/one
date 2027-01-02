import {
  cloudPlanInput,
  cloudProvider,
  createCloudProviderClient,
} from '@forepath/shared/backend/util-cloud-providers';

import { AwsClient } from '../clients/aws.client';

import { AWS_PROVIDER } from './aws.provider';

describe('AWS_PROVIDER', () => {
  it('is a complete provider with its own client', () => {
    expect(cloudProvider.validate?.(AWS_PROVIDER, {} as never)).toBeNull();
    expect(AWS_PROVIDER.client).toBe(AwsClient);
    expect(AWS_PROVIDER.currency).toBe('USD');
  });

  it('marks exactly the secret credentials as secret', () => {
    expect(AWS_PROVIDER.credentials.filter(({ secret }) => secret).map(({ key }) => key)).toEqual([
      'AWS_PROVISIONING_ACCESS_KEY_ID',
      'AWS_PROVISIONING_SECRET_ACCESS_KEY',
    ]);
  });

  it('never uses the usual variables of AWS, which may belong to the file storage', () => {
    const keys = AWS_PROVIDER.credentials.map(({ key }) => key);

    expect(keys.filter((key) => !key.startsWith('AWS_PROVISIONING_'))).toEqual([]);
    expect(() =>
      createCloudProviderClient(AWS_PROVIDER, { AWS_ACCESS_KEY_ID: 'key', AWS_SECRET_ACCESS_KEY: 'secret' }),
    ).toThrow('AWS_PROVISIONING_ACCESS_KEY_ID is not set');
  });

  it('passes disk, subnet and security group of a plan on', () => {
    expect(cloudPlanInput(AWS_PROVIDER, { diskSizeGb: 50, subnetId: 'subnet-1', securityGroupId: 'sg-1' })).toEqual({
      diskSizeGb: 50,
      subnetId: 'subnet-1',
      securityGroupId: 'sg-1',
    });
  });
});
