import { cloudProvider, createCloudProviderClient } from '@forepath/shared/backend/util-cloud-providers';

import { DataforestClient } from '../clients/dataforest.client';

import { DATAFOREST_PROVIDER } from './dataforest.provider';

describe('DATAFOREST_PROVIDER', () => {
  it('is a complete provider with its own client', () => {
    expect(cloudProvider.validate?.(DATAFOREST_PROVIDER, {} as never)).toBeNull();
    expect(DATAFOREST_PROVIDER.client).toBe(DataforestClient);
    expect(DATAFOREST_PROVIDER.currency).toBe('EUR');
  });

  it('marks exactly the secret credentials as secret', () => {
    expect(DATAFOREST_PROVIDER.credentials.filter(({ secret }) => secret).map(({ key }) => key)).toEqual([
      'DATAFOREST_API_TOKEN',
    ]);
  });

  it('knows that addresses come late and disks only grow', () => {
    expect(DATAFOREST_PROVIDER).toMatchObject({ assignsPublicIpLate: true, growsOnly: true });
  });

  it('needs token and project', () => {
    expect(() => createCloudProviderClient(DATAFOREST_PROVIDER, { DATAFOREST_API_TOKEN: 'token' })).toThrow(
      'DATAFOREST_PROJECT_ID is not set',
    );
  });
});
